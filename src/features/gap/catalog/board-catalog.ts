/**
 * The board as catalog data (#64): each wrapper row becomes a WrapperRow whose figures are
 * observations with their CoinGecko source, so the same view can be drawn by any catalog renderer.
 * Pure, so it is tested off-device.
 */
import type { Row } from '../board-view.ts'
import { ISSUERS, type Thresholds } from '../gap-engine.ts'
import { REDEMPTION_LABEL, signalLabel } from '../ui/gap-format.ts'
import {
  CATALOG_ID,
  splitRows,
  toneOf,
  type DataModel,
  type Observation,
  type Surface,
  type WrapperRow,
} from './contract.ts'

export interface BoardStock {
  id: string
  ticker: string
  name: string
  image?: string
  reference: { priceUsd: number; at: string }
}

export interface BoardSource {
  /** When the scan ran. */
  scannedAt: Date
  /** "sample" marks every figure synthetic. */
  origin: 'live' | 'sample'
}

const UNDERLYINGS = '/derivatives/underlyings'
const TOKEN_PRICE = '/onchain/simple/networks/solana/token_price'

/** Escape a key for a JSON pointer segment. */
const seg = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1')
const bind = (id: string) => ({ '@path': `/observations/${seg(id)}` })

/** A short, stable fingerprint of what was observed (FNV-1a), not a security hash. */
export function digestOf(parts: (string | number)[]): string {
  let h = 0x811c9dc5
  for (const ch of parts.join('|')) {
    h ^= ch.codePointAt(0) ?? 0
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return `fnv1a:${h.toString(16).padStart(8, '0')}`
}

function observe(
  model: DataModel,
  o: Omit<Observation, 'digest' | 'coverage' | 'synthetic' | 'retrievedAt'>,
  src: BoardSource,
): void {
  model.observations[o.id] = {
    ...o,
    coverage: 'CoinGecko',
    retrievedAt: src.scannedAt.toISOString(),
    synthetic: src.origin === 'sample',
    digest: digestOf([o.id, o.exact, o.endpoint, o.query, o.pointer]),
  }
}

/** One wrapper row as catalog data; adds its observations to the model. */
export function wrapperRowOf(
  model: DataModel,
  stock: BoardStock,
  { reading, signals }: Row,
  src: BoardSource,
): WrapperRow {
  const q = reading.quote
  const issuer = ISSUERS[q.issuer]
  const key = `${q.issuer}:${q.symbol}`
  const shareId = `gw:share:${stock.ticker}`
  if (!model.observations[shareId])
    observe(
      model,
      {
        id: shareId,
        metric: `${stock.ticker} share price`,
        exact: String(stock.reference.priceUsd),
        readable: `$${stock.reference.priceUsd.toFixed(2)}`,
        unit: 'USD',
        endpoint: UNDERLYINGS,
        query: `rwa_ids=${stock.id}&underlying_type=rwa`,
        pointer: `/[id=${stock.id}]/current_price`,
        observedAt: stock.reference.at,
      },
      src,
    )
  let price = null
  if (q.priceUsd !== null) {
    observe(
      model,
      {
        id: `gw:price:${key}`,
        metric: `${q.symbol} token price`,
        exact: String(q.priceUsd),
        readable: `$${q.priceUsd.toFixed(2)}`,
        unit: 'USD',
        endpoint: `${TOKEN_PRICE}/${q.mint}`,
        query: 'include_total_reserve_in_usd=true',
        pointer: `/data/attributes/token_prices/${q.mint}`,
      },
      src,
    )
    price = bind(`gw:price:${key}`)
  }
  let pool = null
  if (q.reserveUsd !== null) {
    observe(
      model,
      {
        id: `gw:pool:${key}`,
        metric: `${q.symbol} main pool liquidity`,
        exact: String(q.reserveUsd),
        readable: `$${Math.round(q.reserveUsd)}`,
        unit: 'USD',
        endpoint: `${TOKEN_PRICE}/${q.mint}`,
        query: 'include_total_reserve_in_usd=true',
        pointer: `/data/attributes/total_reserve_in_usd/${q.mint}`,
      },
      src,
    )
    pool = bind(`gw:pool:${key}`)
  }
  let gap = null
  if (reading.gap !== null && price) {
    const pct = reading.gap * 100
    observe(
      model,
      {
        id: `gw:gap:${key}`,
        metric: `${q.symbol} gap to one ${stock.ticker} share`,
        exact: String(reading.gap),
        readable: `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`,
        unit: 'fraction',
        endpoint: 'derived',
        query: `gw:price:${key},${shareId}`,
        pointer: '',
        derivation: `price / (share x ${q.sharesPerToken}) - 1`,
        observedAt: reading.reference.at.toISOString(),
      },
      src,
    )
    gap = bind(`gw:gap:${key}`)
  }
  return {
    issuer: q.issuer,
    issuerName: issuer.name,
    symbol: q.symbol,
    ...(q.image ? { tokenImage: q.image } : {}),
    ...(q.issuerImage ? { issuerImage: q.issuerImage } : {}),
    tone: toneOf(reading, signals),
    gap,
    price,
    pool,
    signals: signals.map((s) => ({ kind: s.kind, label: signalLabel(s) })),
    redemption: reading.redemption,
    redemptionLabel: REDEMPTION_LABEL[reading.redemption],
    redeemers: issuer.redeemers,
  }
}

/**
 * The whole board as one data model: a wrapper table per stock, rows widest live gap first and
 * unpriced rows after them, every figure an observation.
 */
export function boardModel(
  stocks: { stock: BoardStock; rows: Row[] }[],
  thresholds: Thresholds,
  src: BoardSource,
): DataModel {
  const model: DataModel = { observations: {}, wrappers: {}, synthetic: src.origin === 'sample' }
  const bandPct = thresholds.band.kind === 'pct-below' ? thresholds.band.pct : 0
  for (const { stock, rows } of stocks) {
    const { live, folded } = splitRows(rows)
    model.wrappers[stock.ticker] = {
      ticker: stock.ticker,
      name: stock.name,
      ...(stock.image ? { image: stock.image } : {}),
      thresholds: { riskPct: thresholds.riskPct, bandPct },
      rows: [...live, ...folded].map((r) => wrapperRowOf(model, stock, r, src)),
    }
  }
  return model
}

/** One stock's wrapper table as a catalog surface over the board's data model. */
export function stockSurface(model: DataModel, ticker: string): Surface {
  return {
    catalogId: CATALOG_ID,
    components: [{ id: 'root', component: 'WrapperComparisonTable', stock: { '@path': `/wrappers/${seg(ticker)}` } }],
    dataModel: model,
  }
}
