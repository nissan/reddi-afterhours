/** The due-diligence card's types and zod-free readers (#65); safe to load at app start. */
import type { Component } from '../../../vendor/reddi-ui/components.ts'
import type { DataModel } from '../../../vendor/reddi-ui/types.ts'

/** The components a card may use; anything else and the card is not drawn. */
export const CARD_COMPONENTS = new Set(['Column', 'Text', 'VerdictCard', 'AnswerTriad', 'FigureTiles', 'CitationList'])

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export function isMint(s: string): boolean {
  return MINT.test(s)
}

export interface Card {
  runId: string
  startedAt: string
  synthetic: boolean
  components: Component[]
  model: DataModel
}

export type CardResult =
  | { kind: 'card'; card: Card }
  /** Reddi-REDD has no finished brief for this mint yet. */
  | { kind: 'none' }
  /** The reply was refused; nothing is drawn. Reasons are for logs, not the screen. */
  | { kind: 'invalid'; reasons: string[] }

/** What a new brief would cost, shown before the user taps (SC-022-03). */
export interface BriefQuote {
  quoteUsdc: string
  symbol: string
  /** What Reddi-REDD locks while the run is open, as it words it. */
  lockUsdc: string
}

export function readQuote(status: number, body: unknown): BriefQuote | null {
  if (status !== 200 || !body || typeof body !== 'object') return null
  const b = body as { quoteUsdc?: unknown; lockUsdc?: unknown; asset?: { symbol?: unknown } }
  if (typeof b.quoteUsdc !== 'string' || !/^\d{1,6}\.\d{1,6}$/.test(b.quoteUsdc)) return null
  return {
    quoteUsdc: b.quoteUsdc,
    symbol: typeof b.asset?.symbol === 'string' ? b.asset.symbol.slice(0, 20) : '',
    lockUsdc: typeof b.lockUsdc === 'string' ? b.lockUsdc.slice(0, 120) : '',
  }
}

export type RunStart = { kind: 'started' } | { kind: 'off' } | { kind: 'refused'; reason: string }

/** The backend's answer to a paid run request. Nothing is requested before the user's tap. */
export function readRunStart(status: number, body: unknown): RunStart {
  if (status === 200 || status === 202) return { kind: 'started' }
  const err = body && typeof body === 'object' ? (body as { error?: unknown }).error : undefined
  if (status === 403 && err === 'paid_runs_off') return { kind: 'off' }
  if (status === 409) return { kind: 'refused', reason: 'over the spending cap' }
  return { kind: 'refused', reason: typeof err === 'string' ? err.slice(0, 80) : `status ${status}` }
}
