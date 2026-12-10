/**
 * Weekend backfill from CoinGecko token history (issue #83). Pure and dependency-free, shared with
 * the backend. CoinGecko keeps hourly candles for each Solana token but no history for the share
 * itself, so the share is stood in for by the token's own price in regular hours (our captures
 * measured regular-hours gaps of 0.7% or less): Friday's close and Monday 10:00 New York time.
 * These outcomes are labelled as backfilled and kept apart from GapWatch's own record.
 */
import { lastCloseBefore, sessionAt, SUSPECT_GAP_PCT, type IssuerId } from './gap-engine.ts'
import { bandOf, MIN_RECORDED_GAP_PCT, OUTCOME_DELAY_MS, regularOpenAt, type BackfillCell } from './history.ts'

export const BACKFILL_SOURCE = 'coingecko-token-history' as const

/** One CoinGecko onchain OHLCV candle: [start unix seconds, open, high, low, close, volume]. */
export type Candle = [number, number, number, number, number, number]

const HOUR = 3600

/** A weekend gap read from token candles and where the token stood at 10:00 on Monday. */
export interface BackfillOutcome {
  source: typeof BACKFILL_SOURCE
  mint: string
  stockId: string
  issuer: IssuerId
  symbol: string
  /** New York date of the open after the weekend, YYYY-MM-DD. */
  openDate: string
  peakAt: string
  /** Signed percent of the widest weekend hourly close over Friday's close. */
  peakGapPct: number
  /** Signed percent from Friday's close to 10:00 on Monday (the share's stand-in move). */
  mondayMovePct: number
  /** 'share' when Monday's price sat nearer the weekend peak than Friday's close. */
  mover: 'token' | 'share'
}

/** The open after a weekend, with the close before it. */
export interface WeekendWindow {
  openDate: string
  openAt: Date
  lastClose: Date
}

/**
 * Opens between two New York dates (inclusive) that follow a weekend: more than two days after the
 * last regular close. Computed once per backfill, because lastCloseBefore walks the calendar.
 */
export function weekendWindows(fromDate: string, toDate: string): WeekendWindow[] {
  const out: WeekendWindow[] = []
  for (let d = new Date(`${fromDate}T12:00:00Z`); ; d = new Date(d.getTime() + 86_400_000)) {
    const iso = d.toISOString().slice(0, 10)
    if (iso > toDate) break
    const openAt = regularOpenAt(iso)
    if (!openAt) continue
    const lastClose = lastCloseBefore(new Date(openAt.getTime() - 60_000))
    if (openAt.getTime() - lastClose.getTime() > 48 * HOUR * 1000) out.push({ openDate: iso, openAt, lastClose })
  }
  return out
}

/**
 * Backfilled outcomes for one wrapper. Skips a weekend without a candle at Friday's close or at
 * 10:00 on Monday, a peak under MIN_RECORDED_GAP_PCT, and a peak past SUSPECT_GAP_PCT (#80).
 */
export function weekendOutcomes(
  candles: Candle[],
  wrapper: { mint: string; stockId: string; issuer: IssuerId; symbol: string },
  windows: WeekendWindow[],
): BackfillOutcome[] {
  const byStart = new Map<number, Candle>()
  for (const c of candles) if (c.every(Number.isFinite) && c[4] > 0) byStart.set(c[0], c)
  const starts = [...byStart.keys()].sort((a, b) => a - b)
  const out: BackfillOutcome[] = []
  for (const w of windows) {
    const closeS = Math.floor(w.lastClose.getTime() / 1000)
    const openS = Math.floor(w.openAt.getTime() / 1000)
    // Price at Friday's close: the close of the hour ending then.
    const friday = byStart.get(closeS - HOUR)?.[4]
    // Price at open + 30 minutes: the open of the hour starting then, or the close of the hour before.
    const checkS = openS + OUTCOME_DELAY_MS / 1000
    const monday = byStart.get(checkS)?.[1] ?? byStart.get(checkS - HOUR)?.[4]
    if (!friday || !monday) continue
    let peak: { at: number; gap: number } | null = null
    for (const s of starts) {
      if (s < closeS || s + HOUR > openS) continue
      if (sessionAt(new Date((s + HOUR / 2) * 1000)).session !== 'weekend') continue
      const gap = byStart.get(s)![4] / friday - 1
      if (!peak || Math.abs(gap) > Math.abs(peak.gap)) peak = { at: s + HOUR, gap }
    }
    if (!peak) continue
    const pct = Math.abs(peak.gap) * 100
    if (pct < MIN_RECORDED_GAP_PCT || pct > SUSPECT_GAP_PCT) continue
    const peakPrice = friday * (1 + peak.gap)
    const tokenMove = Math.abs(monday / peakPrice - 1)
    const shareMove = Math.abs(monday / friday - 1)
    out.push({
      source: BACKFILL_SOURCE,
      ...wrapper,
      openDate: w.openDate,
      peakAt: new Date(peak.at * 1000).toISOString(),
      peakGapPct: round2(peak.gap * 100),
      mondayMovePct: round2((monday / friday - 1) * 100),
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
