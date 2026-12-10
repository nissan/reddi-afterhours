/**
 * Closed-market backfill from CoinGecko token history (issues #83, #86). Pure and dependency-free,
 * shared with the backend. CoinGecko keeps hourly candles for each Solana token but no history for
 * the share itself, so the share is stood in for by the token's own price in regular hours (our
 * captures measured regular-hours gaps of 0.7% or less): at the last close and at 10:00 New York
 * time at the next open. Only the weekend and overnight sessions are read, because there the gap is
 * measured against the last close (readGap); after hours and pre-market use the live share price,
 * which has no history. These outcomes are labelled as backfilled and kept apart from our own record.
 */
import { lastCloseBefore, sessionAt, SUSPECT_GAP_PCT, type IssuerId, type Session } from './gap-engine.ts'
import { bandOf, MIN_RECORDED_GAP_PCT, OUTCOME_DELAY_MS, regularOpenAt, type BackfillCell } from './history.ts'

export const BACKFILL_SOURCE = 'coingecko-token-history' as const

/** One CoinGecko onchain OHLCV candle: [start unix seconds, open, high, low, close, volume]. */
export type Candle = [number, number, number, number, number, number]

/** Sessions the backfill covers. */
export type BackfillSession = Extract<Session, 'weekend' | 'overnight'>

const HOUR = 3600

/** A closed-market gap read from token candles and where the token stood at 10:00 at the next open. */
export interface BackfillOutcome {
  source: typeof BACKFILL_SOURCE
  mint: string
  stockId: string
  issuer: IssuerId
  symbol: string
  /** Session of the widest reading, as in GapWatch's own record. */
  session: BackfillSession
  /** New York date of the open, YYYY-MM-DD. */
  openDate: string
  peakAt: string
  /** Signed percent of the widest hourly close over the last close. */
  peakGapPct: number
  /** Signed percent from the last close to 10:00 at the open (the share's stand-in move). */
  openMovePct: number
  /** 'share' when the price at the open sat nearer the peak than the last close. */
  mover: 'token' | 'share'
}

/** One regular open with the close before it. */
export interface OpenWindow {
  openDate: string
  openAt: Date
  lastClose: Date
}

/** Every regular open between two New York dates (inclusive). lastCloseBefore runs once per open. */
export function openWindows(fromDate: string, toDate: string): OpenWindow[] {
  const out: OpenWindow[] = []
  for (let d = new Date(`${fromDate}T12:00:00Z`); ; d = new Date(d.getTime() + 86_400_000)) {
    const iso = d.toISOString().slice(0, 10)
    if (iso > toDate) break
    const openAt = regularOpenAt(iso)
    if (!openAt) continue
    out.push({ openDate: iso, openAt, lastClose: lastCloseBefore(new Date(openAt.getTime() - 60_000)) })
  }
  return out
}

/**
 * Backfilled outcomes for one wrapper. The peak is the widest weekend or overnight hourly close
 * against the last close. Skips an open without a candle at the last close or at 10:00, a peak
 * under MIN_RECORDED_GAP_PCT, and a peak past SUSPECT_GAP_PCT (#80).
 */
export function closedOutcomes(
  candles: Candle[],
  wrapper: { mint: string; stockId: string; issuer: IssuerId; symbol: string },
  windows: OpenWindow[],
): BackfillOutcome[] {
  const byStart = new Map<number, Candle>()
  for (const c of candles) if (c.every(Number.isFinite) && c[4] > 0) byStart.set(c[0], c)
  const starts = [...byStart.keys()].sort((a, b) => a - b)
  const out: BackfillOutcome[] = []
  for (const w of windows) {
    const closeS = Math.floor(w.lastClose.getTime() / 1000)
    const openS = Math.floor(w.openAt.getTime() / 1000)
    // Price at the last close: the close of the hour ending then.
    const last = byStart.get(closeS - HOUR)?.[4]
    // Price at open + 30 minutes: the open of the hour starting then, or the close of the hour before.
    const checkS = openS + OUTCOME_DELAY_MS / 1000
    const atOpen = byStart.get(checkS)?.[1] ?? byStart.get(checkS - HOUR)?.[4]
    if (!last || !atOpen) continue
    let peak: { at: number; gap: number; session: BackfillSession } | null = null
    for (const s of starts) {
      if (s < closeS || s + HOUR > openS) continue
      const session: Session = sessionAt(new Date((s + HOUR / 2) * 1000)).session
      if (session !== 'weekend' && session !== 'overnight') continue
      const gap = byStart.get(s)![4] / last - 1
      if (!peak || Math.abs(gap) > Math.abs(peak.gap)) peak = { at: s + HOUR, gap, session }
    }
    if (!peak) continue
    const pct = Math.abs(peak.gap) * 100
    if (pct < MIN_RECORDED_GAP_PCT || pct > SUSPECT_GAP_PCT) continue
    const peakPrice = last * (1 + peak.gap)
    const tokenMove = Math.abs(atOpen / peakPrice - 1)
    const shareMove = Math.abs(atOpen / last - 1)
    out.push({
      source: BACKFILL_SOURCE,
      ...wrapper,
      session: peak.session,
      openDate: w.openDate,
      peakAt: new Date(peak.at * 1000).toISOString(),
      peakGapPct: round2(peak.gap * 100),
      openMovePct: round2((atOpen / last - 1) * 100),
      mover: shareMove > tokenMove ? 'share' : 'token',
    })
  }
  return out
}

/** Counts per issuer and gap band, the only part of the backfill the app receives. */
export function backfillCells(outcomes: Pick<BackfillOutcome, 'issuer' | 'peakGapPct' | 'mover'>[]): BackfillCell[] {
  const cells = new Map<string, BackfillCell>()
  for (const o of outcomes) {
    const band = bandOf(o.peakGapPct)
    if (band < 0) continue
    const key = `${o.issuer}:${band}`
    const c = cells.get(key) ?? { issuer: o.issuer, band, n: 0, shareCaughtUp: 0, tokenGaveBack: 0 }
    c.n += 1
    if (o.mover === 'share') c.shareCaughtUp += 1
    else c.tokenGaveBack += 1
    cells.set(key, c)
  }
  return [...cells.values()].sort((a, b) => a.issuer.localeCompare(b.issuer) || a.band - b.band)
}

const round2 = (x: number) => Math.round(x * 100) / 100
