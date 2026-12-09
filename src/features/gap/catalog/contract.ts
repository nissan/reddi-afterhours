/**
 * The GapWatch part of the shared component catalog (@redditech/reddi-ui, nissan/reddi-redd#74),
 * held here as a vendored contract so the app never imports Reddi-REDD code at runtime (#64).
 * Shapes agreed with the catalog builder on 9 Dec 2026. When the package is published, this file
 * is replaced by a vendored copy of its source and `npm run sync:catalog -- --check` keeps it in step.
 * Pure and dependency-free: no React, React Native or DOM.
 */

export const CATALOG_ID = 'https://reddi-redd-web.vercel.app/a2ui/catalog/v1.json'

export type Tone = 'risk' | 'band' | 'premium' | 'discount' | 'idle'
export type IssuerId = 'xstocks' | 'ondo' | 'backpack' | 'securitize'
export type Redemption = 'open' | 'closed' | 'unknown'

/** A data-model binding, as in A2UI 1.0: the value lives at this JSON pointer. */
export interface Bind {
  '@path': string
}

/** One cited figure. Same shape as Reddi-REDD's ViewObservation, so both apps cite alike. */
export interface Observation {
  id: string
  metric: string
  /** Exact value as stored, for the citation. */
  exact: string
  /** Rounded for reading. */
  readable: string
  unit: string
  coverage: string
  endpoint: string
  query: string
  pointer: string
  retrievedAt: string
  observedAt?: string
  digest: string
  synthetic: boolean
  derivation?: string
  note?: string
}

export interface WrapperSignal {
  kind: 'risk' | 'buy-in'
  label: string
}

export interface WrapperRow {
  issuer: IssuerId
  issuerName: string
  symbol: string
  tokenImage?: string
  issuerImage?: string
  tone: Tone
  /** gw:gap:<issuer>:<symbol>, a fraction (0.031 = +3.1%). */
  gap: Bind | null
  /** gw:price:<issuer>:<symbol>, USD per token. */
  price: Bind | null
  /** gw:pool:<issuer>:<symbol>, USD in the main pool. */
  pool: Bind | null
  signals: WrapperSignal[]
  redemption: Redemption
  redemptionLabel: string
  redeemers: string
}

export interface WrapperStock {
  ticker: string
  name: string
  image?: string
  thresholds: { riskPct: number; bandPct: number }
  /** Widest live gap first; rows with no usable gap after them (the renderer folds those). */
  rows: WrapperRow[]
}

export interface DataModel {
  observations: Record<string, Observation>
  wrappers: Record<string, WrapperStock>
}

export type Component =
  | { id: string; component: 'Column'; children: string[] }
  | { id: string; component: 'WrapperComparisonTable'; stock: Bind }
  | { id: string; component: 'GapGauge'; row: Bind }
  | { id: string; component: 'TokenMark'; issuer: IssuerId; tokenImage?: string; issuerImage?: string }

export interface Surface {
  catalogId: string
  root: string
  components: Component[]
  dataModel: DataModel
}

export const ISSUER_IDS: readonly IssuerId[] = ['xstocks', 'ondo', 'backpack', 'securitize']
const TONES: readonly Tone[] = ['risk', 'band', 'premium', 'discount', 'idle']
const KINDS = new Set(['Column', 'WrapperComparisonTable', 'GapGauge', 'TokenMark'])

/** Resolve a JSON pointer such as /wrappers/TSLA/rows/0 against the data model. */
export function resolve(model: DataModel, path: string): unknown {
  if (!path.startsWith('/')) return undefined
  let at: unknown = model
  for (const raw of path.slice(1).split('/')) {
    const key = raw.replace(/~1/g, '/').replace(/~0/g, '~')
    if (at === null || typeof at !== 'object' || !Object.prototype.hasOwnProperty.call(at, key)) return undefined
    at = (at as Record<string, unknown>)[key]
  }
  return at
}

/** The observation a figure binding points at, or undefined. */
export function figure(model: DataModel, bind: Bind | null): Observation | undefined {
  if (!bind) return undefined
  const m = /^\/observations\/(.+)$/.exec(bind['@path'])
  return m ? model.observations[m[1].replace(/~1/g, '/').replace(/~0/g, '~')] : undefined
}

/** A figure's exact value as a number, or null when unbound or not numeric. */
export function figureValue(model: DataModel, bind: Bind | null): number | null {
  const o = figure(model, bind)
  if (!o) return null
  const n = Number(o.exact)
  return Number.isFinite(n) ? n : null
}

/**
 * Check a surface before it is drawn. Returns a list of problems, each naming the field; empty
 * means it can be rendered. Figures must bind to an observation that exists.
 */
export function validate(surface: Surface): string[] {
  const errs: string[] = []
  if (surface.catalogId !== CATALOG_ID) errs.push(`catalogId: expected ${CATALOG_ID}`)
  const ids = new Set<string>()
  for (const [i, c] of surface.components.entries()) {
    const at = `components[${i}]`
    if (!KINDS.has(c.component)) {
      errs.push(`${at}.component: unknown component "${String(c.component)}"`)
      continue
    }
    if (ids.has(c.id)) errs.push(`${at}.id: duplicate "${c.id}"`)
    ids.add(c.id)
    if (c.component === 'WrapperComparisonTable') {
      const stock = resolve(surface.dataModel, c.stock['@path'])
      if (!stock || !/^\/wrappers\/[^/]+$/.test(c.stock['@path']))
        errs.push(`${at}.stock: no stock at ${c.stock['@path']}`)
    }
    if (c.component === 'GapGauge') {
      const m = /^\/wrappers\/([^/]+)\/rows\/\d+$/.exec(c.row['@path'])
      const row = resolve(surface.dataModel, c.row['@path']) as WrapperRow | undefined
      if (!m || !row) errs.push(`${at}.row: no wrapper row at ${c.row['@path']}`)
      else if (!row.gap) errs.push(`${at}.row: a gauge needs a row with a gap`)
    }
    if (c.component === 'TokenMark' && !ISSUER_IDS.includes(c.issuer)) errs.push(`${at}.issuer: unknown issuer`)
  }
  for (const c of surface.components) {
    if (c.component === 'Column')
      for (const child of c.children)
        if (!ids.has(child)) errs.push(`${c.id}.children: unknown component id "${child}"`)
  }
  if (!ids.has(surface.root)) errs.push(`root: unknown component id "${surface.root}"`)

  for (const [ticker, stock] of Object.entries(surface.dataModel.wrappers)) {
    for (const [r, row] of stock.rows.entries()) {
      const at = `wrappers.${ticker}.rows[${r}]`
      if (!ISSUER_IDS.includes(row.issuer)) errs.push(`${at}.issuer: unknown issuer`)
      if (!TONES.includes(row.tone)) errs.push(`${at}.tone: unknown tone`)
      for (const field of ['gap', 'price', 'pool'] as const) {
        const bind = row[field]
        if (bind === null) continue
        if (!bind || typeof bind['@path'] !== 'string')
          errs.push(`${at}.${field}: a figure must bind to an observation`)
        else if (!figure(surface.dataModel, bind)) errs.push(`${at}.${field}: no observation at ${bind['@path']}`)
      }
      // A risk row may have no gap (issuer paused); every other coloured row is coloured by its gap.
      if (row.tone !== 'idle' && row.tone !== 'risk' && !row.gap)
        errs.push(`${at}.gap: a ${row.tone} row must bind its gap`)
    }
  }
  return errs
}
