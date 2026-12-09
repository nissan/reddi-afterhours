/**
 * GapWatch's view of the shared component catalog (@redditech/reddi-ui, nissan/reddi-redd#74).
 * The catalog itself is vendored in src/vendor/reddi-ui (see scripts/sync-catalog.mjs), so the app
 * never imports Reddi-REDD code at runtime (#64). This file only names the parts the board uses and
 * adds the figure readers the native renderer needs. Pure: no React, React Native or DOM.
 */
// Only zod-free parts of the catalog are imported here, so the board never loads the validator
// (and zod) at app start; validation lives in check.ts and loads when a screen needs it.
import type { Component as CatalogComponent } from '../../../vendor/reddi-ui/components.ts'
import type {
  Bound,
  DataModel as CatalogModel,
  IssuerId,
  Tone,
  ViewObservation,
  WrapperRowData,
  WrapperStockData,
} from '../../../vendor/reddi-ui/types.ts'

export { barGeometry, splitRows, thresholdsOf, toneOf, toneOfStatus } from '../../../vendor/reddi-ui/board.ts'

/** The shared catalog's id; a test keeps it equal to the vendored catalog's CATALOG_ID. */
export const CATALOG_ID = 'https://reddi-redd-web.vercel.app/a2ui/catalog/v1.json'

/** Resolve a JSON Pointer in the data model; undefined when it names nothing (same rule as the catalog's). */
export function resolve(model: unknown, path: string): unknown {
  if (!path.startsWith('/')) return undefined
  if (path === '/') return model
  let at: unknown = model
  for (const raw of path.slice(1).split('/')) {
    const key = raw.replace(/~1/g, '/').replace(/~0/g, '~')
    if (at === null || typeof at !== 'object' || !Object.prototype.hasOwnProperty.call(at, key)) return undefined
    at = (at as Record<string, unknown>)[key]
  }
  return at
}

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
