/**
 * Catalog validation for a surface (#64). Loads the vendored catalog's zod schemas, so import it
 * only where a surface is about to be drawn, never from the board's start-up path.
 */
import { validate, validateModel } from '../../../vendor/reddi-ui/validate.ts'
import { CATALOG_ID, type Surface } from './contract.ts'

/**
 * The catalog's component validation plus its data-model check (every figure bound to an
 * observation that exists). Returns the problems, each naming the field; empty means drawable.
 */
export function check(surface: Surface): string[] {
  const reasons: string[] = []
  if (surface.catalogId !== CATALOG_ID) reasons.push(`catalogId: expected ${CATALOG_ID}`)
  const v = validate(surface.components, surface.dataModel)
  if (!v.ok) reasons.push(...v.reasons)
  const m = validateModel(surface.dataModel)
  if (!m.ok) reasons.push(...m.reasons)
  return reasons
}
