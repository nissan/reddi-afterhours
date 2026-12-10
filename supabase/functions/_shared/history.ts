/**
 * Similar-gap history (issue #14, UC-012). Pure and dependency-free so the backend's outcome job
 * and the app's alert text use the same rules. This is GapWatch's own record of how past gaps
 * ended at the next open; it is never a forecast for the gap in front of the user.
 */
import {
  ISSUERS,
  newYorkParts,
  screenImplausible,
  sessionAt,
  THIN_POOL_USD,
  type IssuerId,
  type Session,
  type WrapperQuote,
} from './gap-engine.ts'
import type { QuotesPayload } from './quotes.ts'

/** A gap smaller than this is noise, not a gap worth recording. */
export const MIN_RECORDED_GAP_PCT = 0.25
/** Lower edges of the gap bands used for matching, in absolute percent. */
export const GAP_BANDS_PCT = [MIN_RECORDED_GAP_PCT, 1, 2, 4] as const
/** The outcome is read this long after the regular open. */
export const OUTCOME_DELAY_MS = 30 * 60 * 1000
/** A scan within this distance of the outcome time counts as "at" it. */
export const OUTCOME_TOLERANCE_MS = 10 * 60 * 1000
/** Fewer matches than this and the app says "not enough history yet". */
export const MIN_MATCHES = 5
/** A gap that shrank to at most this fraction of its peak counts as closed. */
export const CLOSED_FRACTION = 0.5

/** One wrapper's gap over one closed-market period and what it was 30 minutes after the open. */
export interface GapOutcome {
  mint: string
  stockId: string
  issuer: IssuerId
  symbol: string
  /** Session of the widest reading in the closed period. */
  session: Session
  peakAt: string
  /** Signed percent at the peak, e.g. 3.1. */
  peakGapPct: number
  /** New York date of the regular open this outcome belongs to, YYYY-MM-DD. */
  openDate: string
  /** Signed percent 30 minutes after the open. */
  openGapPct: number
  /** The gap shrank to half its peak size or less. */
  closed: boolean
  /** Which side moved more between the peak and the outcome. */
  mover: 'token' | 'share'
}

export interface ScanRow {
  at: Date
  payload: QuotesPayload
}

/** Backfilled weekend outcomes for one issuer and gap band (#83). */
export interface BackfillCell {
  issuer: IssuerId
  band: number
  n: number
  /** Monday's price sat nearer the weekend peak than Friday's close. */
  shareCaughtUp: number
  tokenGaveBack: number
}

/** Closed-market gaps backfilled from CoinGecko token history for one session, as counts only. */
export interface WeekendBackfill {
  source: 'coingecko-token-history'
  /** First and last open dates covered, YYYY-MM-DD. */
  from: string
  to: string
  cells: BackfillCell[]
}

/** The history the backend serves inside /quotes. */
export interface GapHistory {
  /** First stored scan: the record's start date. */
  since: string
  outcomes: GapOutcome[]
  /** Older weekends from CoinGecko token history; absent until the backfill has run. */
  weekendBackfill?: WeekendBackfill
  /** Weeknight overnight gaps from CoinGecko token history (#86); same shape, separate so v0.1.8 is unaffected. */
  overnightBackfill?: WeekendBackfill
}

export interface HistorySummary {
  n: number
  closed: number
  /** Median absolute gap at the open, percent; null under MIN_MATCHES. */
  medianOpenGapPct: number | null
  since: string
  /** Session of the gap being matched. Regular-hours gaps have no record to match. */
  session?: Session
  /** Set when our own record is too thin and the CoinGecko backfill has enough matches. */
  backfill?: { n: number; shareCaughtUp: number; tokenGaveBack: number; from: string; session: 'weekend' | 'overnight' }
}

/** The UTC instant of 09:30 New York time on a New York date, or null if that is not a trading open. */
export function regularOpenAt(nyDate: string): Date | null {
  const [y, m, d] = nyDate.split('-').map(Number)
  for (const offsetH of [4, 5]) {
    const t = new Date(Date.UTC(y, m - 1, d, 9 + offsetH, 30))
    const p = newYorkParts(t)
    if (p.date === nyDate && p.minutes === 9 * 60 + 30) {
      return sessionAt(new Date(t.getTime() + 60_000)).session === 'regular' ? t : null
    }
  }
  return null
}

export function bandOf(gapPct: number): number {
  const a = Math.abs(gapPct)
  let band = -1
  GAP_BANDS_PCT.forEach((lo, i) => {
    if (a >= lo) band = i
  })
  return band
}

/**
 * Outcomes for one regular open from stored scans (ascending or not). The closed period is every
 * scan after the last regular-session scan before the open; the outcome is the scan nearest
 * open + 30 minutes. Wrappers without a trusted reading at both ends are skipped.
 */
export function outcomesForOpen(scans: ScanRow[], nyDate: string): GapOutcome[] {
  const openAt = regularOpenAt(nyDate)
  if (!openAt) return []
  const target = openAt.getTime() + OUTCOME_DELAY_MS
  const sorted = [...scans].sort((a, b) => a.at.getTime() - b.at.getTime())
  const before = sorted.filter((s) => s.at < openAt)
  let lastRegular = -1
  before.forEach((s, i) => {
    if (sessionAt(s.at).session === 'regular') lastRegular = i
  })
  const closedPeriod = before.slice(lastRegular + 1)
  let check: ScanRow | null = null
  for (const s of sorted) {
    const d = Math.abs(s.at.getTime() - target)
    if (d <= OUTCOME_TOLERANCE_MS && (!check || d < Math.abs(check.at.getTime() - target))) check = s
  }
  if (!check || closedPeriod.length === 0) return []

  type Peak = { scan: ScanRow; stockId: string; gap: number; price: number; fair: number; session: Session }
  const peaks = new Map<string, Peak>()
  for (const scan of closedPeriod) {
    const { session } = sessionAt(scan.at) // once per scan, not per wrapper
    for (const stock of scan.payload.stocks) {
      for (const w of screenImplausible(stock.wrappers, stock.reference.priceUsd)) {
        const r = trustedGap(w, stock.reference.priceUsd, session)
        if (!r || w.priceUsd === null) continue
        const prev = peaks.get(w.mint)
        if (!prev || Math.abs(r.gap) > Math.abs(prev.gap)) {
          peaks.set(w.mint, { scan, stockId: stock.id, gap: r.gap, price: w.priceUsd, fair: r.fair, session })
        }
      }
    }
  }

  const out: GapOutcome[] = []
  const checkSession = sessionAt(check.at).session
  for (const stock of check.payload.stocks) {
    for (const w of screenImplausible(stock.wrappers, stock.reference.priceUsd)) {
      const peak = peaks.get(w.mint)
      if (!peak || Math.abs(peak.gap) * 100 < MIN_RECORDED_GAP_PCT) continue
      const r = trustedGap(w, stock.reference.priceUsd, checkSession)
      if (!r || w.priceUsd === null) continue
      const tokenMove = Math.abs(w.priceUsd / peak.price - 1)
      const shareMove = Math.abs(r.fair / peak.fair - 1)
      out.push({
        mint: w.mint,
        stockId: peak.stockId,
        issuer: w.issuer,
        symbol: w.symbol,
        session: peak.session,
        peakAt: peak.scan.at.toISOString(),
        peakGapPct: round2(peak.gap * 100),
        openDate: nyDate,
        openGapPct: round2(r.gap * 100),
        closed: Math.abs(r.gap) <= Math.abs(peak.gap) * CLOSED_FRACTION,
        mover: tokenMove >= shareMove ? 'token' : 'share',
      })
    }
  }
  return out
}

const round2 = (x: number) => Math.round(x * 100) / 100

/**
 * The gap readGap would report as trusted ('ok'), or null. Same rules (quoted market, priced, pool
 * at least THIN_POOL_USD) without readGap's reference labelling, whose last-close search walks the
 * calendar on every call: over a weekend of scans that cost ~15 s of CPU in the Edge Function.
 */
function trustedGap(w: WrapperQuote, refUsd: number, session: Session): { gap: number; fair: number } | null {
  if (!ISSUERS[w.issuer]?.quoted(session) || w.priceUsd === null) return null
  if (w.reserveUsd === null || w.reserveUsd < THIN_POOL_USD) return null
  const fair = refUsd * w.sharesPerToken
  return { gap: w.priceUsd / fair - 1, fair }
}

/** Past outcomes like this gap: same issuer, same session, same gap band. */
export function summarise(
  history: GapHistory,
  match: { issuer: IssuerId; session: Session; gapPct: number },
): HistorySummary {
  if (match.session === 'regular')
    return { n: 0, closed: 0, medianOpenGapPct: null, since: history.since, session: 'regular' }
  const band = bandOf(match.gapPct)
  const hits = history.outcomes.filter(
    (o) => o.issuer === match.issuer && o.session === match.session && band >= 0 && bandOf(o.peakGapPct) === band,
  )
  const n = hits.length
  if (n < MIN_MATCHES) {
    const source =
      match.session === 'weekend'
        ? history.weekendBackfill
        : match.session === 'overnight'
          ? history.overnightBackfill
          : undefined
    const cell = band >= 0 ? source?.cells.find((c) => c.issuer === match.issuer && c.band === band) : undefined
    const backfill =
      cell && cell.n >= MIN_MATCHES && source
        ? {
            n: cell.n,
            shareCaughtUp: cell.shareCaughtUp,
            tokenGaveBack: cell.tokenGaveBack,
            from: source.from,
            session: match.session as 'weekend' | 'overnight',
          }
        : undefined
    return { n, closed: 0, medianOpenGapPct: null, since: history.since, ...(backfill ? { backfill } : {}) }
  }
  const abs = hits.map((o) => Math.abs(o.openGapPct)).sort((a, b) => a - b)
  const mid = Math.floor(n / 2)
  const median = n % 2 ? abs[mid] : (abs[mid - 1] + abs[mid]) / 2
  return { n, closed: hits.filter((o) => o.closed).length, medianOpenGapPct: round2(median), since: history.since }
}

function day(iso: string): string {
  const d = new Date(iso)
  return `${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]}`
}

/** One line for an alert or the gap detail. Past tense only: it describes the record, never this gap. */
export function historyLine(s: HistorySummary): string {
  if (s.session === 'regular') return 'Similar gaps: the record covers closed-market gaps only.'
  if (s.backfill) {
    const b = s.backfill
    const open = b.session === 'weekend' ? "Monday's open" : 'the open'
    return `${b.n} similar ${b.session} gaps since ${day(`${b.from}T12:00:00Z`)} ${b.from.slice(0, 4)}: by ${open} the share had caught up in ${b.shareCaughtUp} and the token had given back in ${b.tokenGaveBack} (CoinGecko token history).`
  }
  if (s.medianOpenGapPct === null) return `Similar gaps: not enough history yet (${s.n}).`
  return `${s.n} similar gaps since ${day(s.since)}: ${s.closed} closed by the open, median gap at the open ${s.medianOpenGapPct.toFixed(2)}% (GapWatch's own record).`
}

/** Drop anything malformed so a bad history never breaks the board. */
export function parseHistory(value: unknown): GapHistory | undefined {
  const v = value as GapHistory | undefined
  if (!v || typeof v.since !== 'string' || !Array.isArray(v.outcomes)) return undefined
  const outcomes = v.outcomes.filter(
    (o) =>
      o &&
      typeof o.issuer === 'string' &&
      typeof o.session === 'string' &&
      Number.isFinite(o.peakGapPct) &&
      Number.isFinite(o.openGapPct) &&
      typeof o.closed === 'boolean',
  )
  const weekendBackfill = parseBackfill(v.weekendBackfill)
  const overnightBackfill = parseBackfill(v.overnightBackfill)
  return {
    since: v.since,
    outcomes,
    ...(weekendBackfill ? { weekendBackfill } : {}),
    ...(overnightBackfill ? { overnightBackfill } : {}),
  }
}

function parseBackfill(value: unknown): WeekendBackfill | undefined {
  const b = value as WeekendBackfill | undefined
  const date = /^\d{4}-\d{2}-\d{2}$/
  if (!b || b.source !== 'coingecko-token-history' || !Array.isArray(b.cells)) return undefined
  if (typeof b.from !== 'string' || !date.test(b.from) || typeof b.to !== 'string' || !date.test(b.to)) return undefined
  const count = (x: unknown) => Number.isInteger(x) && (x as number) >= 0
  const cells = b.cells.filter(
    (c) =>
      c &&
      typeof c.issuer === 'string' &&
      Number.isInteger(c.band) &&
      count(c.n) &&
      count(c.shareCaughtUp) &&
      count(c.tokenGaveBack) &&
      c.shareCaughtUp + c.tokenGaveBack === c.n,
  )
  return { source: b.source, from: b.from, to: b.to, cells }
}
