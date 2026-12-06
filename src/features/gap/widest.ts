/** The home-screen widget's rows (issue #8, SC-007-01). Pure so it is tested without a device. */
import { readGap } from './gap-engine.ts'
import { referenceOf, type QuotesPayload } from './quotes.ts'

export interface WidestRow {
  ticker: string
  symbol: string
  issuer: string
  /** Signed percent, e.g. 1.1 for +1.1%. */
  gapPct: number
}

export interface WidestSummary {
  rows: WidestRow[]
  /** Minutes since the board was generated. */
  ageMin: number
  origin: QuotesPayload['origin']
}

/** The n widest gaps among readings the engine trusts (liquid, priced, market quoted). */
export function widestGaps(board: QuotesPayload, now: Date, n = 3): WidestSummary {
  const rows: WidestRow[] = []
  for (const stock of board.stocks) {
    const ref = referenceOf(stock)
    for (const w of stock.wrappers) {
      const r = readGap(w, ref, now)
      if (r.state !== 'ok' || r.gap === null) continue
      rows.push({ ticker: stock.ticker, symbol: w.symbol, issuer: w.issuer, gapPct: r.gap * 100 })
    }
  }
  rows.sort((a, b) => Math.abs(b.gapPct) - Math.abs(a.gapPct))
  const ageMin = Math.max(0, Math.floor((now.getTime() - new Date(board.generatedAt).getTime()) / 60_000))
  return { rows: rows.slice(0, n), ageMin, origin: board.origin }
}

export function ageLabel(min: number): string {
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const h = Math.floor(min / 60)
  return h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} days ago`
}
