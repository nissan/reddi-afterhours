/**
 * The quotes payload the backend serves (issue #4) and the app reads (issue #5).
 * Dependency-free so the Deno backend can import it too.
 */
import { screenImplausible, type IssuerId, type Reference, type WrapperQuote } from './gap-engine.ts'
import type { GapHistory } from './history.ts'

export interface StockQuotes {
  /** CoinGecko RWA id, e.g. "tesla". */
  id: string
  name: string
  ticker: string
  reference: { priceUsd: number; at: string }
  wrappers: WrapperQuote[]
  /** The stock's CoinGecko image (its company logo), when it has one. */
  image?: string
}

export interface QuotesPayload {
  generatedAt: string
  /** Shown beside every price. */
  attribution: 'Data provided by CoinGecko'
  /** "live" from the backend scan; "sample" for the bundled capture. */
  origin: 'live' | 'sample'
  stocks: StockQuotes[]
  /** Similar-gap history (#14), from backends that record it. Read it through parseHistory. */
  history?: GapHistory
}

export function referenceOf(stock: StockQuotes): Reference {
  return { priceUsd: stock.reference.priceUsd, at: new Date(stock.reference.at) }
}

const ISSUER_IDS: IssuerId[] = ['xstocks', 'ondo', 'backpack', 'securitize']

/** Images are only ever loaded from CoinGecko's image host; anything else is dropped. */
export function safeImage(url: unknown): string | undefined {
  return typeof url === 'string' && /^https:\/\/(coin-images|assets)\.coingecko\.com\//.test(url) ? url : undefined
}

/** Reject anything that would make the board lie: missing prices are null, never zero or strings. */
export function parseQuotes(value: unknown): QuotesPayload {
  const v = value as QuotesPayload
  if (!v || typeof v.generatedAt !== 'string' || !Array.isArray(v.stocks)) throw new Error('quotes: bad payload')
  for (const s of v.stocks) {
    if (typeof s.id !== 'string' || !(s.reference?.priceUsd > 0) || typeof s.reference.at !== 'string') {
      throw new Error(`quotes: bad reference for ${String(s?.id)}`)
    }
    for (const w of s.wrappers) {
      if (!ISSUER_IDS.includes(w.issuer)) throw new Error(`quotes: unknown issuer ${String(w.issuer)}`)
      if (w.priceUsd !== null && !(typeof w.priceUsd === 'number' && w.priceUsd > 0)) {
        throw new Error(`quotes: bad price for ${w.mint}`)
      }
      if (!(w.sharesPerToken > 0)) throw new Error(`quotes: bad sharesPerToken for ${w.mint}`)
      if (w.suspect !== undefined) {
        const x = w.suspect
        if (!(typeof x?.priceUsd === 'number' && x.priceUsd > 0) || !Number.isFinite(x.gapPct) || w.priceUsd !== null) {
          throw new Error(`quotes: bad suspect price for ${w.mint}`)
        }
      }
      w.image = safeImage(w.image)
      w.issuerImage = safeImage(w.issuerImage)
    }
    // Backends from before #80 send implausible prices as they came; screen them here too.
    s.wrappers = screenImplausible(s.wrappers, s.reference.priceUsd)
    s.image = safeImage(s.image)
  }
  return v
}

/**
 * Real CoinGecko responses captured on 5 Dec 2026 05:20 UTC (a Saturday, US market closed):
 * /derivatives/underlyings?rwa_ids=tesla and /onchain/simple/networks/solana/token_price for the
 * four Solana Tesla mints. Used when the app is offline before its first live load, and labelled
 * as a sample on screen.
 */
export const SAMPLE_QUOTES: QuotesPayload = {
  generatedAt: '2026-12-05T05:20:37Z',
  attribution: 'Data provided by CoinGecko',
  origin: 'sample',
  stocks: [
    {
      id: 'tesla',
      name: 'Tesla',
      ticker: 'TSLA',
      reference: { priceUsd: 405.3325, at: '2026-12-05T05:20:37Z' },
      wrappers: [
        {
          issuer: 'xstocks',
          mint: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB',
          symbol: 'TSLAx',
          priceUsd: 409.80197008897176,
          sharesPerToken: 1,
          reserveUsd: 1812404.3366736611,
          paused: false,
        },
        {
          issuer: 'backpack',
          mint: 'TSLAqBbv4CNCnzWFeB7LmydAyEiNMJtve7DYKLpdK4S',
          symbol: 'TSLA',
          priceUsd: 409.3246875297083,
          sharesPerToken: 1,
          reserveUsd: 466295.95577256806,
          paused: false,
        },
        {
          issuer: 'ondo',
          mint: 'KeGv7bsfR4MheC1CkmnAVceoApjrkvBhHYjWb67ondo',
          symbol: 'TSLAon',
          priceUsd: null,
          sharesPerToken: 1,
          reserveUsd: 1966.8259852315468,
          paused: false,
        },
        {
          issuer: 'securitize',
          mint: 'HMgreFGFGZswE8L2zF2hNeWaSunwFAV93gWiTB9tjFUv',
          symbol: 'TSLA',
          priceUsd: null,
          sharesPerToken: 1,
          reserveUsd: null,
          paused: false,
        },
      ],
    },
  ],
}
