/**
 * The due-diligence card (#65): token due diligence on a wrapper mint, composed by Reddi-REDD's
 * agent and fetched through the GapWatch backend. Nothing here trusts the reply: it is drawn only
 * when it is a well-formed A2UI 1.0 stream for the shared catalog, every figure is bound to an
 * observation the reply carries, and it uses only components GapWatch draws. Pure, tested off-device.
 */
// Loads the catalog's zod schemas: the app imports this file lazily, only when the card is fetched.
import { CATALOG_ID } from '../catalog/contract.ts'
import { applyMessages, type A2uiMessage } from '../../../vendor/reddi-ui/messages.ts'
import { validate, validateModel } from '../../../vendor/reddi-ui/validate.ts'
import { CARD_COMPONENTS, type CardResult } from './dd-types.ts'

export { CARD_COMPONENTS, isMint, readQuote, readRunStart } from './dd-types.ts'
export type { BriefQuote, Card, CardResult, RunStart } from './dd-types.ts'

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
