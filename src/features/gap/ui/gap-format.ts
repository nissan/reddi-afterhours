import type { GapReading, GapState, Redemption, Session, Signal } from '@/features/gap/gap-engine'

export const SESSION_LABEL: Record<Session, string> = {
  regular: 'US market open',
  pre: 'Pre-market',
  after: 'After hours',
  overnight: 'Overnight',
  weekend: 'Weekend',
  holiday: 'US holiday',
}

export const STATE_LABEL: Record<Exclude<GapState, 'ok'>, string> = {
  'no-price': 'No CoinGecko price',
  thin: 'Pool too thin to price',
  'market-closed': 'Market closed',
  suspect: 'Price set aside as implausible',
}

/** A whole-number signed percent with separators, e.g. 82474.46 -> "+82,474%". */
function signedPct(p: number): string {
  return `${p >= 0 ? '+' : '−'}${Math.abs(Math.round(p)).toLocaleString('en-US')}%`
}

/** A wrapper left off the live rows, in one short phrase for the folded line under a stock. */
export function foldedLabel(r: GapReading): string {
  if (r.state === 'ok') return 'no price'
  if (r.state === 'suspect' && r.quote.suspect)
    return `price set aside: CoinGecko quoted ${usd(r.quote.suspect.priceUsd)} a token, ${signedPct(r.quote.suspect.gapPct)} against the share, and no other liquid wrapper trades near it`
  return STATE_LABEL[r.state]
    .replace(/^No /, 'no ')
    .replace(/^Pool /, 'pool ')
    .replace(/^Market /, 'market ')
    .replace(/^Price /, 'price ')
}

export const REDEMPTION_LABEL: Record<Redemption, string> = {
  open: 'Redemption open now',
  closed: 'Redemption closed now',
  unknown: 'Redemption hours not published',
}

export function usd(v: number | null): string {
  if (v === null) return '—'
  return `$${v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
}

export function compactUsd(v: number | null): string {
  if (v === null) return 'unknown'
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`
  if (v >= 1_000) return `$${Math.round(v / 1_000)}k`
  return `$${Math.round(v)}`
}

/** A fractional gap as a signed percent, e.g. 0.031 -> "+3.10%". */
export function fmtGap(gap: number | null): string {
  if (gap === null) return '—'
  const p = gap * 100
  return `${p >= 0 ? '+' : ''}${p.toFixed(2)}%`
}

export function gapPct(r: GapReading): string {
  if (r.gap === null) return '—'
  const p = r.gap * 100
  return `${p >= 0 ? '+' : ''}${p.toFixed(2)}%`
}

export function signalLabel(s: Signal): string {
  if (s.kind === 'buy-in') return s.unusual ? 'Under your fair value (unusual)' : 'Under your fair value'
  if (s.reason === 'paused') return 'Risk: issuer paused'
  if (s.reason === 'spike-likely-to-revert') return 'Risk: spike, likely to revert'
  return s.unusual ? 'Risk: gap while redemption is open' : 'Risk: gap past your threshold'
}

export function ago(from: Date, now: Date): string {
  const m = Math.max(0, Math.round((now.getTime() - from.getTime()) / 60_000))
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 48) return `${h} h ago`
  return `${Math.round(h / 24)} days ago`
}
