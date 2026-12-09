/** What the board shows and how it colours it (dark terminal restyle). Pure, so it is tested off-device. */
import type { GapReading, Session, Signal, Thresholds } from './gap-engine.ts'

/** Meaning, not direction: a premium is paying over, a discount inside your band is the interesting case. */
export type Tone = 'risk' | 'band' | 'premium' | 'discount' | 'idle'

export function toneOf(reading: GapReading, signals: Signal[]): Tone {
  if (signals.some((s) => s.kind === 'risk')) return 'risk'
  if (signals.some((s) => s.kind === 'buy-in')) return 'band'
  if (reading.state !== 'ok' || reading.gap === null) return 'idle'
  return reading.gap > 0 ? 'premium' : 'discount'
}

export type SessionTone = 'open' | 'extended' | 'closed'

export function sessionTone(session: Session): SessionTone {
  if (session === 'regular') return 'open'
  if (session === 'pre' || session === 'after') return 'extended'
  return 'closed'
}

export interface BarGeometry {
  /** Marker position, 0..1 across the bar; 0.5 is the share price. */
  marker: number
  /** Risk band edges either side of the centre, 0..1. */
  riskLow: number
  riskHigh: number
  /** Fair-value band edge below the centre, 0..1. */
  bandLow: number
  /** Half-width of the bar, in percent. */
  scalePct: number
  /** The gap is beyond the bar's scale. */
  clipped: boolean
}

/** A bar centred on the share price, wide enough to show the risk band with room to spare. */
export function barGeometry(gap: number, thresholds: Thresholds): BarGeometry {
  const bandPct = thresholds.band.kind === 'pct-below' ? thresholds.band.pct : 0
  const scalePct = Math.max(thresholds.riskPct * 1.6, bandPct * 1.6, 2)
  const at = (pct: number) => 0.5 + Math.max(-1, Math.min(1, pct / scalePct)) / 2
  const pct = gap * 100
  return {
    marker: at(pct),
    riskLow: at(-thresholds.riskPct),
    riskHigh: at(thresholds.riskPct),
    bandLow: at(-bandPct),
    scalePct,
    clipped: Math.abs(pct) > scalePct,
  }
}

export interface Row {
  reading: GapReading
  signals: Signal[]
}

/** Live rows get full cards; rows without a usable price fold into one line per stock. */
export function splitRows(rows: Row[]): { live: Row[]; folded: Row[] } {
  const live: Row[] = []
  const folded: Row[] = []
  for (const r of rows) (r.reading.state === 'ok' && r.reading.gap !== null ? live : folded).push(r)
  live.sort((a, b) => Math.abs(b.reading.gap ?? 0) - Math.abs(a.reading.gap ?? 0))
  return { live, folded }
}

export interface Hero<T> {
  stock: T
  row: Row
}

/** The single widest trusted gap on the board, for the hero card. */
export function heroOf<T>(stocks: { stock: T; rows: Row[] }[]): Hero<T> | null {
  let best: Hero<T> | null = null
  for (const { stock, rows } of stocks) {
    for (const row of splitRows(rows).live) {
      if (!best || Math.abs(row.reading.gap ?? 0) > Math.abs(best.row.reading.gap ?? 0)) best = { stock, row }
    }
  }
  return best
}

/** Widest trusted gap on a stock, or null when none of its wrappers has one. */
export function widestGap(rows: Row[]): number | null {
  const live = splitRows(rows).live
  return live.length ? Math.abs(live[0].reading.gap ?? 0) : null
}

/** Stocks by widest trusted gap; stocks with no live gap last, by name. Stable and pure. */
export function sortByWidest<S extends { stock: { name: string }; rows: Row[] }>(stocks: S[]): S[] {
  return stocks
    .map((s) => ({ s, w: widestGap(s.rows) }))
    .sort((a, b) =>
      a.w === null && b.w === null
        ? a.s.stock.name.localeCompare(b.s.stock.name)
        : a.w === null
          ? 1
          : b.w === null
            ? -1
            : b.w - a.w,
    )
    .map(({ s }) => s)
}

/** Search by ticker or name, case-insensitive; an empty query matches everything. */
export function matchesQuery(stock: { ticker: string; name: string }, query: string): boolean {
  const q = query.trim().toLowerCase()
  return !q || stock.ticker.toLowerCase().includes(q) || stock.name.toLowerCase().includes(q)
}

/** Legal-form words CoinGecko keeps in a company name. Dropped from titles only; search and screen readers keep the full name. */
const LEGAL_TAIL =
  /(?:[\s,]+(?:inc|incorporated|corp|corporation|co|company|ltd|limited|plc|llc|n\.v|s\.a|se|ag|holdings?|group|adr|common stock|ordinary shares|class [a-c])\.?|\s*\((?:the|adr|class [a-c])\))$/i

/** A board-sized company name: "Alphabet Inc. Class A" reads "Alphabet". Never empty: falls back to the full name. */
export function shortName(name: string): string {
  let s = name.trim().replace(/^the\s+/i, '')
  for (let prev = ''; prev !== s;) {
    prev = s
    s = s.replace(LEGAL_TAIL, '').replace(/[\s,&-]+$/, '')
  }
  s = s || name.trim()
  return COMMON_NAME[s] ?? s
}

/** Where the name people use is shorter than the legal one, after suffixes are gone. */
const COMMON_NAME: Record<string, string> = {
  'Taiwan Semiconductor Manufacturing': 'Taiwan Semiconductor',
}

export type TitleSize = 'lg' | 'md' | 'sm'

/** Title size steps down with length so a long name wraps onto two lines at most instead of running off screen. */
export function titleSize(name: string): TitleSize {
  return name.length <= 14 ? 'lg' : name.length <= 22 ? 'md' : 'sm'
}
