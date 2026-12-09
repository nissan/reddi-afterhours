/**
 * The due-diligence card (#65): token due diligence on a wrapper mint, composed by Reddi-REDD's
 * agent and fetched through the GapWatch backend. Nothing here trusts the reply: it is drawn only
 * when it is a well-formed A2UI 1.0 stream for the shared catalog, every figure is bound to an
 * observation the reply carries, and it uses only components GapWatch draws. Pure, tested off-device.
 */
import {
  applyMessages,
  CATALOG_ID,
  validate,
  validateModel,
  type A2uiMessage,
  type Component,
  type DataModel,
} from '../../../vendor/reddi-ui/index.ts'

/** The components a card may use; anything else and the card is not drawn. */
export const CARD_COMPONENTS = new Set(['Column', 'Text', 'VerdictCard', 'AnswerTriad', 'FigureTiles', 'CitationList'])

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

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export function isMint(s: string): boolean {
  return MINT.test(s)
}

const invalid = (...reasons: string[]): CardResult => ({ kind: 'invalid', reasons })

/** Read the backend's reply (status and JSON body) into something the screen can act on. */
export function readCard(status: number, body: unknown): CardResult {
  if (status === 404) return { kind: 'none' }
  if (status !== 200) return invalid(`status ${status}`)
  if (!body || typeof body !== 'object' || Array.isArray(body)) return invalid('not an object')
  const b = body as Record<string, unknown>
  if (typeof b.runId !== 'string' || !b.runId) return invalid('runId missing')
  if (typeof b.startedAt !== 'string' || Number.isNaN(Date.parse(b.startedAt))) return invalid('startedAt missing')
  if (b.catalogId !== CATALOG_ID) return invalid('catalogId is not the shared catalog')
  if (!Array.isArray(b.messages) || b.messages.length === 0 || b.messages.length > 8) return invalid('messages missing')
  for (const m of b.messages)
    if (!m || typeof m !== 'object' || (m as { version?: unknown }).version !== '1.0') return invalid('not A2UI 1.0')

  const surfaces = applyMessages(b.messages as A2uiMessage[])
  if (surfaces.size !== 1) return invalid(`expected one surface, got ${surfaces.size}`)
  const [s] = [...surfaces.values()]
  if (s.catalogId !== CATALOG_ID) return invalid('surface catalogId is not the shared catalog')

  const unknown = s.components.filter((c) => !CARD_COMPONENTS.has(c.component)).map((c) => c.component)
  if (unknown.length) return invalid(`not drawn natively: ${[...new Set(unknown)].join(', ')}`)
  const v = validate(s.components, s.model)
  if (!v.ok) return invalid(...v.reasons)
  const m = validateModel(s.model)
  if (!m.ok) return invalid(...m.reasons)

  return {
    kind: 'card',
    card: {
      runId: b.runId,
      startedAt: b.startedAt,
      synthetic: b.synthetic === true || s.model.synthetic === true,
      components: v.components,
      model: s.model,
    },
  }
}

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
