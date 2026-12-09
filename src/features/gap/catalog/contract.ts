/**
 * GapWatch's view of the shared component catalog (@redditech/reddi-ui, nissan/reddi-redd#74).
 * The catalog itself is vendored in src/vendor/reddi-ui (see scripts/sync-catalog.mjs), so the app
 * never imports Reddi-REDD code at runtime (#64). This file only names the parts the board uses and
 * adds the figure readers the native renderer needs. Pure: no React, React Native or DOM.
 */
import {
  CATALOG_ID,
  resolve,
  validate,
  validateModel,
  type Bound,
  type Component as CatalogComponent,
  type DataModel as CatalogModel,
  type IssuerId,
  type Tone,
  type ViewObservation,
  type WrapperRowData,
  type WrapperStockData,
} from '../../../vendor/reddi-ui/index.ts'

export { barGeometry, splitRows, thresholdsOf, toneOf, toneOfStatus } from '../../../vendor/reddi-ui/index.ts'
export { CATALOG_ID, resolve }
export type { Bound, IssuerId, Tone }
export type Observation = ViewObservation
export type WrapperRow = WrapperRowData
export type WrapperStock = WrapperStockData
export type Component = CatalogComponent

/** The board's data model: observations and wrapper tables are always present. */
export interface DataModel extends CatalogModel {
  wrappers: Record<string, WrapperStock>
}

/** A surface as A2UI draws it: components hang from the one with id "root". */
export interface Surface {
  catalogId: string
  components: Component[]
  dataModel: DataModel
}

/** The observation a figure binding points at, or undefined. */
export function figure(model: CatalogModel, bind: Bound | null): Observation | undefined {
  if (!bind) return undefined
  const m = /^\/observations\/([^/]+)$/.exec(bind['@path'])
  return m ? model.observations[m[1].replace(/~1/g, '/').replace(/~0/g, '~')] : undefined
}

/** A figure's exact value as a number, or null when unbound or not numeric. */
export function figureValue(model: CatalogModel, bind: Bound | null): number | null {
  const o = figure(model, bind)
  if (!o) return null
  const n = Number(o.exact)
  return Number.isFinite(n) ? n : null
}

/** A gap figure as a fraction: the catalog accepts "fraction" (GapWatch's), "bps" or "percent". */
export function gapValue(model: CatalogModel, bind: Bound | null): number | null {
  const n = figureValue(model, bind)
  const o = figure(model, bind)
  if (n === null || !o) return null
  if (o.unit === 'bps') return n / 10_000
  if (o.unit === 'percent' || o.unit === '%') return n / 100
  return n
}

/**
 * Check a surface before it is drawn: the catalog's component validation plus its data-model check
 * (every figure bound to an observation that exists). Returns the problems, each naming the field;
 * empty means it can be rendered.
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
