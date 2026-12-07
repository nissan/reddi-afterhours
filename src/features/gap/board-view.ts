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
