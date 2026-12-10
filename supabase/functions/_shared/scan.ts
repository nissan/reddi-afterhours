/**
 * Build the quotes payload from CoinGecko (issue #4). Dependency-free: the backend passes in a
 * CoinGecko getter and a mint reader, tests pass in recorded fixtures.
 */
import {
  screenImplausible,
  sessionAt,
  THIN_POOL_USD,
  type IssuerId,
  type Session,
  type WrapperQuote,
} from './gap-engine.ts'
import { safeImage, type QuotesPayload, type StockQuotes } from './quotes.ts'

export interface StockDef {
  id: string
  name: string
  ticker: string
}

/** The first stocks GapWatch watched, and the default pins. CoinGecko RWA ids. */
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
 * Discovery limits (issue #47, UC-018). Chosen so a scan stays at 2 CoinGecko calls: one
 * underlyings call for every stock and one token-price call, which takes up to 100 mints on the
 * Analyst plan. 100 is also the Solana RPC getMultipleAccounts limit, so the mint read stays one call.
 */
export const DISCOVERY = {
  /** Stocks read from /rwas/markets each day, by tokenized market cap. */
  candidates: 60,
  /** Stocks kept on the board. */
  maxStocks: 24,
  /** Solana mints across the kept stocks. */
  maxMints: 100,
  /** Addresses per onchain token-price call (Analyst plan). */
  priceBatch: 100,
  /** Addresses per onchain tokens/multi call (images only). */
  tokenInfoBatch: 30,
  /** Wrapper lookups in flight at once during discovery. */
  parallel: 6,
  /** More failed wrapper lookups than this aborts discovery, keeping the last universe. */
  maxLookupFailures: 3,
} as const

/** CoinGecko calls one scan may make for a universe of this many mints. */
export function scanBudget(mints: number): number {
  return 1 + Math.max(1, Math.ceil(mints / DISCOVERY.priceBatch))
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Map with at most `limit` promises in flight; results keep input order. */
async function mapPool<T, R>(xs: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(xs.length)
  let next = 0
  const worker = async () => {
    while (next < xs.length) {
      const i = next++
      out[i] = await fn(xs[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, xs.length) }, worker))
  return out
}

function chunks<T>(xs: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size))
  return out
}

interface TokenPrices {
  prices: Record<string, unknown>
  reserves: Record<string, unknown>
}

/** Onchain prices and pool reserves for any number of Solana mints, 100 to a call. */
async function fetchTokenPrices(get: CoinGeckoGet, mints: string[]): Promise<TokenPrices & { calls: number }> {
  const out: TokenPrices = { prices: {}, reserves: {} }
  const batches = chunks(mints, DISCOVERY.priceBatch)
  for (const batch of batches) {
    const body = (await get(`/onchain/simple/networks/solana/token_price/${batch.join(',')}`, {
      include_total_reserve_in_usd: 'true',
    })) as {
      data?: { attributes?: { token_prices?: Record<string, unknown>; total_reserve_in_usd?: Record<string, unknown> } }
    }
    Object.assign(out.prices, body.data?.attributes?.token_prices ?? {})
    Object.assign(out.reserves, body.data?.attributes?.total_reserve_in_usd ?? {})
  }
  return { ...out, calls: batches.length }
}

async function underlyingPrices(get: CoinGeckoGet, ids: string[]): Promise<Record<string, number | null>> {
  const rows = (await get('/derivatives/underlyings', {
    rwa_ids: ids.join(','),
    underlying_type: 'rwa',
    per_page: '250',
  })) as { id: string; current_price?: number }[]
  const out: Record<string, number | null> = {}
  for (const id of ids) out[id] = num((Array.isArray(rows) ? rows : []).find((x) => x.id === id)?.current_price)
  return out
}

/**
 * Solana wrappers of each given stock, from /rwas/{id}?tokens=true, plus images: the stock's from the
 * same call, each token's from onchain tokens/multi calls, each issuer's from /rwas/issuers/{id}.
 * Changes rarely; cache it. An image lookup that fails never fails the universe.
 */
export async function loadUniverse(get: CoinGeckoGet, stocks: StockDef[] = STOCKS): Promise<UniverseEntry[]> {
  const out: UniverseEntry[] = []
  const issuerIds = new Map<IssuerId, string>()
  for (const stock of stocks) {
    const rwa = (await get(`/rwas/${stock.id}`, { tokens: 'true' })) as { tokens?: RwaToken[]; image?: Images }
    out.push(wrappersOf(stock, rwa, issuerIds))
  }
  await addImages(get, out, issuerIds)
  return out
}

function wrappersOf(
  stock: StockDef,
  rwa: { tokens?: RwaToken[]; image?: Images },
  issuerIds: Map<IssuerId, string>,
): UniverseEntry {
  const wrappers: UniverseEntry['wrappers'] = []
  const seen = new Set<string>()
  for (const t of rwa.tokens ?? []) {
    const mint = t.platforms?.solana
    const issuer = issuerFromName(t.issuer_details?.name)
    if (!mint || !issuer || seen.has(mint)) continue
    seen.add(mint)
    wrappers.push({ issuer, mint, symbol: (t.symbol ?? '').toUpperCase() })
    if (t.issuer_details?.id && !issuerIds.has(issuer)) issuerIds.set(issuer, t.issuer_details.id)
  }
  return { stock, wrappers, image: safeImage(rwa.image?.small) ?? null }
}

async function addImages(get: CoinGeckoGet, out: UniverseEntry[], issuerIds: Map<IssuerId, string>) {
  const mints = out.flatMap((u) => u.wrappers.map((w) => w.mint))
  const tokenImages: Record<string, string | undefined> = {}
  for (const batch of chunks(mints, DISCOVERY.tokenInfoBatch)) {
    try {
      const multi = (await get(`/onchain/networks/solana/tokens/multi/${batch.join(',')}`, {})) as {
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
}

export interface Discovery {
  entries: UniverseEntry[]
  warnings: string[]
}

/**
 * The daily discovery (UC-018): every tokenized stock CoinGecko lists, by tokenized market cap,
 * kept when it has a Solana wrapper priced with a pool above the thin-pool floor and a share price
 * from the underlyings endpoint, up to DISCOVERY.maxStocks and DISCOVERY.maxMints. A stock whose
 * last liquid wrapper went thin is simply not kept, so it leaves the board at the next scan.
 * Throws only when the stock list itself fails; the caller then keeps the previous universe.
 */
export async function discoverUniverse(get: CoinGeckoGet): Promise<Discovery> {
  const warnings: string[] = []
  const markets = (await get('/rwas/markets', {
    asset_type: 'stock',
    order: 'market_cap_desc',
    per_page: String(DISCOVERY.candidates),
  })) as { id?: string; symbol?: string; name?: string }[]
  if (!Array.isArray(markets)) throw new Error('rwas/markets: not a list')

  const issuerIds = new Map<IssuerId, string>()
  const stocks: StockDef[] = []
  for (const m of markets) {
    if (!m.id || !/^[a-z0-9-]{1,64}$/.test(m.id) || stocks.some((x) => x.id === m.id)) continue
    stocks.push({ id: m.id, name: m.name ?? m.id, ticker: (m.symbol ?? m.id).toUpperCase() })
  }
  // A few lookups at a time, so a 60-stock discovery finishes in seconds without bursting the rate limit.
  const looked = await mapPool(stocks, DISCOVERY.parallel, async (stock) => {
    try {
      return {
        stock,
        rwa: (await get(`/rwas/${stock.id}`, { tokens: 'true' })) as { tokens?: RwaToken[]; image?: Images },
      }
    } catch (e) {
      return { stock, error: String(e) }
    }
  })
  const failed = looked.filter((x) => 'error' in x)
  // Many failures mean CoinGecko is struggling (or rate limiting), not that stocks vanished: keep yesterday's.
  if (failed.length > DISCOVERY.maxLookupFailures) throw new Error(`discovery: ${failed.length} wrapper lookups failed`)
  const candidates: UniverseEntry[] = []
  for (const x of looked) {
    if ('error' in x) {
      warnings.push(`${x.stock.id}: wrapper lookup failed, skipped today: ${x.error}`)
      continue
    }
    const entry = wrappersOf(x.stock, x.rwa, issuerIds)
    if (entry.wrappers.length) candidates.push(entry)
  }

  const tp = await fetchTokenPrices(
    get,
    candidates.flatMap((u) => u.wrappers.map((w) => w.mint)),
  )
  const isLiquid = (mint: string) => num(tp.prices[mint]) !== null && (num(tp.reserves[mint]) ?? 0) >= THIN_POOL_USD
  const liquid = candidates.filter((u) => u.wrappers.some((w) => isLiquid(w.mint)))
  for (const u of candidates)
    if (!liquid.includes(u)) warnings.push(`${u.stock.id}: no Solana wrapper above the thin-pool floor`)

  const refs = liquid.length
    ? await underlyingPrices(
        get,
        liquid.map((u) => u.stock.id),
      )
    : {}
  const kept: UniverseEntry[] = []
  let mints = 0
  // A mint belongs to one stock on the board: alert memory, list keys and the token-price batch key on it.
  const claimed = new Set<string>()
  for (const u of liquid) {
    const dupes = u.wrappers.filter((w) => claimed.has(w.mint))
    if (dupes.length) {
      warnings.push(`${u.stock.id}: ${dupes.map((w) => w.symbol).join(', ')} already listed under another stock`)
      u.wrappers = u.wrappers.filter((w) => !claimed.has(w.mint))
      if (!u.wrappers.some((w) => isLiquid(w.mint))) continue
    }
    if (refs[u.stock.id] == null) {
      warnings.push(`${u.stock.id}: no underlying share price`)
      continue
    }
    if (kept.length >= DISCOVERY.maxStocks || mints + u.wrappers.length > DISCOVERY.maxMints) {
      warnings.push(`${u.stock.id}: over the board cap`)
      continue
    }
    kept.push(u)
    for (const w of u.wrappers) claimed.add(w.mint)
    mints += u.wrappers.length
  }
  // Issuer images only for issuers that made the board.
  const used = new Set(kept.flatMap((u) => u.wrappers.map((w) => w.issuer)))
  for (const issuer of [...issuerIds.keys()]) if (!used.has(issuer)) issuerIds.delete(issuer)
  await addImages(get, kept, issuerIds)
  return { entries: kept, warnings }
}

/** One implausible price held off the board (#80), kept so we can tell glitches from real dislocations. */
export interface GapAnomaly {
  scannedAt: string
  session: Session
  stockId: string
  ticker: string
  mint: string
  issuer: IssuerId
  symbol: string
  /** CoinGecko's onchain price for one token, as received. */
  priceUsd: number
  referenceUsd: number
  sharesPerToken: number
  gapPct: number
  reserveUsd: number | null
  /** The other wrappers' prices per share on the same scan, for comparison. */
  peerShareUsd: number[]
  reason: 'implausible-gap'
}

export interface ScanResult {
  quotes: QuotesPayload
  warnings: string[]
  /** Implausible prices held off the board this scan. */
  anomalies: GapAnomaly[]
  /** CoinGecko requests made, for the quota budget. */
  calls: number
}

/** One scan: one underlyings call for every stock plus one token-price call per 100 mints (see scanBudget). */
export async function scanQuotes(
  get: CoinGeckoGet,
  readMints: MintReader,
  universe: UniverseEntry[],
  now: Date,
): Promise<ScanResult> {
  const warnings: string[] = []
  const ids = universe.map((u) => u.stock.id)
  const mints = universe.flatMap((u) => u.wrappers.map((w) => w.mint))

  const refs = await underlyingPrices(get, ids)
  const tp = await fetchTokenPrices(get, mints)
  const tokenPrices = tp.prices
  const reserves = tp.reserves

  let mintState: Record<string, MintState> = {}
  try {
    mintState = await readMints(mints)
  } catch (e) {
    warnings.push(`mint read failed, multipliers assumed 1: ${String(e)}`)
  }

  const stocks: StockQuotes[] = []
  const anomalies: GapAnomaly[] = []
  const { session } = sessionAt(now)
  for (const u of universe) {
    const ref = refs[u.stock.id] ?? null
    if (ref === null) {
      warnings.push(`${u.stock.id}: no underlying price; stock left off this board`)
      continue
    }
    const raw: WrapperQuote[] = u.wrappers.map((w) => {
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
    const wrappers = screenImplausible(raw, ref)
    for (const w of wrappers) {
      if (!w.suspect) continue
      anomalies.push({
        scannedAt: now.toISOString(),
        session,
        stockId: u.stock.id,
        ticker: u.stock.ticker,
        mint: w.mint,
        issuer: w.issuer,
        symbol: w.symbol,
        priceUsd: w.suspect.priceUsd,
        referenceUsd: ref,
        sharesPerToken: w.sharesPerToken,
        gapPct: w.suspect.gapPct,
        reserveUsd: w.reserveUsd,
        peerShareUsd: wrappers
          .filter((o) => o.mint !== w.mint && o.priceUsd !== null && o.sharesPerToken > 0)
          .map((o) => Math.round(((o.priceUsd as number) / o.sharesPerToken) * 100) / 100),
        reason: w.suspect.reason,
      })
      warnings.push(
        `${u.stock.id}: ${w.symbol} price ${w.suspect.priceUsd} USD implausible (${w.suspect.gapPct}%), held off the board`,
      )
    }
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
    anomalies,
    calls: 1 + tp.calls,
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
