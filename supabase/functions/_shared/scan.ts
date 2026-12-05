/**
 * Build the quotes payload from CoinGecko (issue #4). Dependency-free: the backend passes in a
 * CoinGecko getter and a mint reader, tests pass in recorded fixtures.
 */
import type { IssuerId, WrapperQuote } from './gap-engine.ts'
import type { QuotesPayload, StockQuotes } from './quotes.ts'

export interface StockDef {
  id: string
  name: string
  ticker: string
}

/** The stocks GapWatch watches. CoinGecko RWA ids. */
export const STOCKS: StockDef[] = [
  { id: 'tesla', name: 'Tesla', ticker: 'TSLA' },
  { id: 'nvidia', name: 'Nvidia', ticker: 'NVDA' },
  { id: 'apple', name: 'Apple', ticker: 'AAPL' },
]

export type CoinGeckoGet = (path: string, params: Record<string, string>) => Promise<unknown>

export interface MintState {
  /** Token-2022 scaled UI multiplier; 1 when absent. */
  multiplier: number
  paused: boolean
}
export type MintReader = (mints: string[]) => Promise<Record<string, MintState>>

export interface UniverseEntry {
  stock: StockDef
  wrappers: { issuer: IssuerId; mint: string; symbol: string }[]
}

export function issuerFromName(name: string | undefined): IssuerId | null {
  const n = (name ?? '').toLowerCase()
  if (n.includes('xstocks')) return 'xstocks'
  if (n.includes('ondo')) return 'ondo'
  if (n.includes('backpack')) return 'backpack'
  if (n.includes('securitize')) return 'securitize'
  return null
}

interface RwaToken {
  symbol?: string
  platforms?: Record<string, string | null>
  issuer_details?: { name?: string } | null
}

/** Solana wrappers of each stock, from /rwas/{id}?tokens=true. Changes rarely; cache it. */
export async function loadUniverse(get: CoinGeckoGet, stocks: StockDef[] = STOCKS): Promise<UniverseEntry[]> {
  const out: UniverseEntry[] = []
  for (const stock of stocks) {
    const rwa = (await get(`/rwas/${stock.id}`, { tokens: 'true' })) as { tokens?: RwaToken[] }
    const wrappers: UniverseEntry['wrappers'] = []
    for (const t of rwa.tokens ?? []) {
      const mint = t.platforms?.solana
      const issuer = issuerFromName(t.issuer_details?.name)
      if (mint && issuer) wrappers.push({ issuer, mint, symbol: (t.symbol ?? '').toUpperCase() })
    }
    out.push({ stock, wrappers })
  }
  return out
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

export interface ScanResult {
  quotes: QuotesPayload
  warnings: string[]
  /** CoinGecko requests made, for the quota budget. */
  calls: number
}

/** One scan: 2 CoinGecko calls for every stock in the universe, plus one mint read. */
export async function scanQuotes(
  get: CoinGeckoGet,
  readMints: MintReader,
  universe: UniverseEntry[],
  now: Date,
): Promise<ScanResult> {
  const warnings: string[] = []
  const ids = universe.map((u) => u.stock.id)
  const mints = universe.flatMap((u) => u.wrappers.map((w) => w.mint))

  const underlyings = (await get('/derivatives/underlyings', {
    rwa_ids: ids.join(','),
    underlying_type: 'rwa',
  })) as { id: string; current_price?: number }[]
  const prices = (await get(`/onchain/simple/networks/solana/token_price/${mints.join(',')}`, {
    include_total_reserve_in_usd: 'true',
  })) as {
    data?: { attributes?: { token_prices?: Record<string, unknown>; total_reserve_in_usd?: Record<string, unknown> } }
  }
  const tokenPrices = prices.data?.attributes?.token_prices ?? {}
  const reserves = prices.data?.attributes?.total_reserve_in_usd ?? {}

  let mintState: Record<string, MintState> = {}
  try {
    mintState = await readMints(mints)
  } catch (e) {
    warnings.push(`mint read failed, multipliers assumed 1: ${String(e)}`)
  }

  const stocks: StockQuotes[] = []
  for (const u of universe) {
    const ref = num(underlyings.find((x) => x.id === u.stock.id)?.current_price)
    if (ref === null) {
      warnings.push(`${u.stock.id}: no underlying price; stock left off this board`)
      continue
    }
    const wrappers: WrapperQuote[] = u.wrappers.map((w) => {
      const m = mintState[w.mint]
      return {
        issuer: w.issuer,
        mint: w.mint,
        symbol: w.symbol,
        priceUsd: num(tokenPrices[w.mint]),
        // Assumes the onchain price is per raw token (as reddi-redd did); see docs/DECISIONS.md.
        sharesPerToken: m && m.multiplier > 0 ? m.multiplier : 1,
        reserveUsd: num(reserves[w.mint]),
        paused: m?.paused ?? false,
      }
    })
    stocks.push({
      id: u.stock.id,
      name: u.stock.name,
      ticker: u.stock.ticker,
      reference: { priceUsd: ref, at: now.toISOString() },
      wrappers,
    })
  }

  return {
    quotes: { generatedAt: now.toISOString(), attribution: 'Data provided by CoinGecko', origin: 'live', stocks },
    warnings,
    calls: 2,
  }
}

/** Read Token-2022 scaled UI multiplier and pause state from a jsonParsed mint account. */
export function mintStateFromParsed(account: unknown): MintState {
  const info = (
    account as {
      data?: { parsed?: { info?: { extensions?: { extension: string; state?: Record<string, unknown> }[] } } }
    }
  )?.data?.parsed?.info
  let multiplier = 1
  let paused = false
  for (const ext of info?.extensions ?? []) {
    if (ext.extension === 'scaledUiAmountConfig') {
      const m = Number(ext.state?.multiplier)
      const next = Number(ext.state?.newMultiplier)
      const at = Number(ext.state?.newMultiplierEffectiveTimestamp)
      multiplier = Number.isFinite(m) && m > 0 ? m : 1
      if (Number.isFinite(next) && next > 0 && Number.isFinite(at) && at * 1000 <= Date.now()) multiplier = next
    }
    if (ext.extension === 'pausableConfig') paused = ext.state?.paused === true
  }
  return { multiplier, paused }
}
