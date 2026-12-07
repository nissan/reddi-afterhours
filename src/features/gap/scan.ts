/**
 * Build the quotes payload from CoinGecko (issue #4). Dependency-free: the backend passes in a
 * CoinGecko getter and a mint reader, tests pass in recorded fixtures.
 */
import type { IssuerId, WrapperQuote } from './gap-engine.ts'
import { safeImage, type QuotesPayload, type StockQuotes } from './quotes.ts'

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
  wrappers: { issuer: IssuerId; mint: string; symbol: string; image?: string; issuerImage?: string }[]
  /** The stock's CoinGecko image; null once looked up and absent (so a cached universe can tell). */
  image?: string | null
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
  issuer_details?: { id?: string; name?: string } | null
}

type Images = { thumb?: string; small?: string; large?: string } | null | undefined

// Securitize's token images are the ticker set in text; the app's own badge reads better.
const TEXT_ONLY_TOKEN_IMAGES: IssuerId[] = ['securitize']

/**
 * Solana wrappers of each stock, from /rwas/{id}?tokens=true, plus images: the stock's from the
 * same call, each token's from one onchain tokens/multi call, each issuer's from /rwas/issuers/{id}.
 * Changes rarely; cache it. An image lookup that fails never fails the universe.
 */
export async function loadUniverse(get: CoinGeckoGet, stocks: StockDef[] = STOCKS): Promise<UniverseEntry[]> {
  const out: UniverseEntry[] = []
  const issuerIds = new Map<IssuerId, string>()
  for (const stock of stocks) {
    const rwa = (await get(`/rwas/${stock.id}`, { tokens: 'true' })) as { tokens?: RwaToken[]; image?: Images }
    const wrappers: UniverseEntry['wrappers'] = []
    for (const t of rwa.tokens ?? []) {
      const mint = t.platforms?.solana
      const issuer = issuerFromName(t.issuer_details?.name)
      if (!mint || !issuer) continue
      wrappers.push({ issuer, mint, symbol: (t.symbol ?? '').toUpperCase() })
      if (t.issuer_details?.id && !issuerIds.has(issuer)) issuerIds.set(issuer, t.issuer_details.id)
    }
    out.push({ stock, wrappers, image: safeImage(rwa.image?.small) ?? null })
  }

  const mints = out.flatMap((u) => u.wrappers.map((w) => w.mint))
  const tokenImages: Record<string, string | undefined> = {}
  if (mints.length) {
    try {
      const multi = (await get(`/onchain/networks/solana/tokens/multi/${mints.join(',')}`, {})) as {
        data?: { attributes?: { address?: string; image_url?: string | null } }[]
      }
      for (const d of multi.data ?? []) {
        if (d.attributes?.address) tokenImages[d.attributes.address] = safeImage(d.attributes.image_url)
      }
    } catch {
      // Images are decoration; the board works without them.
    }
  }
  const issuerImages: Partial<Record<IssuerId, string>> = {}
  for (const [issuer, id] of issuerIds) {
    try {
      const info = (await get(`/rwas/issuers/${id}`, {})) as { image?: Images }
      issuerImages[issuer] = safeImage(info.image?.small)
    } catch {
      // As above.
    }
  }
  for (const u of out) {
    for (const w of u.wrappers) {
      if (!TEXT_ONLY_TOKEN_IMAGES.includes(w.issuer)) w.image = tokenImages[w.mint]
      w.issuerImage = issuerImages[w.issuer]
    }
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
        image: w.image,
        issuerImage: w.issuerImage,
      }
    })
    stocks.push({
      id: u.stock.id,
      name: u.stock.name,
      ticker: u.stock.ticker,
      reference: { priceUsd: ref, at: now.toISOString() },
      wrappers,
      image: u.image ?? undefined,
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
