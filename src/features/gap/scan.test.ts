import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import {
  DISCOVERY,
  discoverUniverse,
  loadUniverse,
  mintStateFromParsed,
  scanBudget,
  scanQuotes,
  type CoinGeckoGet,
} from './scan.ts'
import { parseQuotes } from './quotes.ts'

const fx = (name: string) =>
  JSON.parse(readFileSync(new URL(`../../../fixtures/coingecko/${name}`, import.meta.url), 'utf8'))

const calls: string[] = []
const get: CoinGeckoGet = async (path) => {
  calls.push(path)
  if (path === '/rwas/tesla') return fx('rwa-tesla.json')
  if (path === '/derivatives/underlyings') return fx('derivatives-underlyings-tesla.json')
  if (path.startsWith('/onchain/simple/networks/solana/token_price/'))
    return fx('onchain-solana-tesla-token-price.json')
  throw new Error(`unexpected ${path}`)
}

describe('scan', () => {
  it('finds the four Solana Tesla wrappers and builds a valid payload from recorded CoinGecko data', async () => {
    const universe = await loadUniverse(get, [{ id: 'tesla', name: 'Tesla', ticker: 'TSLA' }])
    assert.deepEqual(
      universe[0].wrappers.map((w) => w.issuer),
      ['xstocks', 'ondo', 'backpack', 'securitize'],
    )
    const now = new Date('2026-12-05T05:20:37Z')
    const r = await scanQuotes(get, async () => ({}), universe, now)
    const q = parseQuotes(r.quotes)
    assert.equal(q.origin, 'live')
    assert.equal(q.stocks[0].reference.priceUsd, 405.3325)
    const byIssuer = Object.fromEntries(q.stocks[0].wrappers.map((w) => [w.issuer, w]))
    assert.equal(Math.round(byIssuer.xstocks.priceUsd! * 100) / 100, 409.8)
    assert.equal(byIssuer.ondo.priceUsd, null)
    assert.equal(Math.round(byIssuer.ondo.reserveUsd!), 1967)
    assert.equal(byIssuer.securitize.reserveUsd, null)
    assert.equal(r.calls, 2)
  })

  it('leaves a stock off the board when CoinGecko has no underlying price', async () => {
    const universe = [{ stock: { id: 'nvidia', name: 'Nvidia', ticker: 'NVDA' }, wrappers: [] }]
    const r = await scanQuotes(get, async () => ({}), universe, new Date())
    assert.equal(r.quotes.stocks.length, 0)
    assert.match(r.warnings[0], /nvidia: no underlying price/)
  })

  it('keeps scanning when the mint read fails', async () => {
    const universe = await loadUniverse(get, [{ id: 'tesla', name: 'Tesla', ticker: 'TSLA' }])
    const r = await scanQuotes(get, async () => Promise.reject(new Error('rpc down')), universe, new Date())
    assert.equal(r.quotes.stocks[0].wrappers[0].sharesPerToken, 1)
    assert.match(r.warnings[0], /mint read failed/)
  })
})

describe('mint state', () => {
  it('reads the scaled UI multiplier and pause flag from a real TSLAx mint account', () => {
    const acct = JSON.parse(
      readFileSync(new URL('../../../fixtures/solana/mint-XsDoVfq-tslax.json', import.meta.url), 'utf8'),
    )
    assert.deepEqual(mintStateFromParsed(acct.result?.value ?? acct.value ?? acct), { multiplier: 1, paused: false })
  })
})

describe('universe images', () => {
  it('reads stock, token and issuer images from CoinGecko and drops anything off its image host', async () => {
    const rwa = fx('rwa-tesla.json')
    const mints: string[] = rwa.tokens
      .map((t: { platforms?: Record<string, string> }) => t.platforms?.solana)
      .filter(Boolean)
    const seen: string[] = []
    const getImg: CoinGeckoGet = async (path) => {
      seen.push(path)
      if (path === '/rwas/tesla') return rwa
      if (path.startsWith('/onchain/networks/solana/tokens/multi/'))
        return {
          data: mints.map((address, i) => ({
            attributes: {
              address,
              image_url:
                i === 0
                  ? 'https://evil.example/x.png'
                  : `https://coin-images.coingecko.com/coins/images/${i}/large/t.png`,
            },
          })),
        }
      if (path.startsWith('/rwas/issuers/'))
        return {
          image: { small: `https://coin-images.coingecko.com/categories/images/1/small/${path.split('/').pop()}.png` },
        }
      throw new Error(`unexpected ${path}`)
    }
    const [u] = await loadUniverse(getImg, [{ id: 'tesla', name: 'Tesla', ticker: 'TSLA' }])
    assert.match(u.image ?? '', /^https:\/\/coin-images\.coingecko\.com\//)
    const by = Object.fromEntries(u.wrappers.map((w) => [w.issuer, w]))
    assert.equal(by[u.wrappers[0].issuer].image, undefined, 'off-host image dropped')
    assert.match(by.backpack.image ?? '', /coin-images/)
    assert.equal(by.securitize.image, undefined, 'text-only token images skipped')
    assert.match(by.xstocks.issuerImage ?? '', /xstocks-ecosystem/)
    assert.equal(seen.filter((p) => p.startsWith('/rwas/issuers/')).length, 4)

    const r = await scanQuotes(get, async () => ({}), [u], new Date('2026-12-05T05:20:37Z'))
    const q = parseQuotes(r.quotes)
    assert.match(q.stocks[0].image ?? '', /coin-images/)
    assert.match(q.stocks[0].wrappers.find((w) => w.issuer === 'backpack')?.image ?? '', /coin-images/)
  })

  it('keeps the universe when image lookups fail', async () => {
    const [u] = await loadUniverse(get, [{ id: 'tesla', name: 'Tesla', ticker: 'TSLA' }])
    assert.equal(u.wrappers.length, 4)
    assert.ok(u.wrappers.every((w) => w.image === undefined))
  })
})

/**
 * A synthetic CoinGecko for discovery (issue #47). Tesla is the real 5 Dec capture; the rest are
 * made-up stocks whose shapes follow it. `liquid` stocks have one xStocks wrapper with a $50k pool,
 * `thin` ones only a $2k pool, `noRef` ones no underlying price, `offChain` ones no Solana wrapper.
 */
function fakeCoinGecko(opts: { liquid: number; thin?: string[]; noRef?: string[]; offChain?: string[] }) {
  const ids = ['tesla', ...Array.from({ length: opts.liquid - 1 }, (_, i) => `stock-${i + 1}`)]
  const all = [...ids, ...(opts.thin ?? []), ...(opts.noRef ?? []), ...(opts.offChain ?? [])]
  const mintOf = (id: string) => `Mint${id.replace(/-/g, '')}xxxxxxxxxxxxxxxxxxxxxxxxxxxx`.slice(0, 44)
  const tesla = fx('rwa-tesla.json')
  const teslaPrices = fx('onchain-solana-tesla-token-price.json').data.attributes
  const calls: string[] = []
  const get: CoinGeckoGet = async (path, params) => {
    calls.push(path)
    if (path === '/rwas/markets') {
      assert.equal(params.asset_type, 'stock')
      return all.map((id) => ({ id, symbol: id === 'tesla' ? 'tsla' : id.slice(0, 4), name: id, asset_type: 'stock' }))
    }
    if (path === '/rwas/tesla') return tesla
    if (path.startsWith('/rwas/issuers/')) return {}
    if (path.startsWith('/rwas/')) {
      const id = path.split('/').pop()!
      if (opts.offChain?.includes(id))
        return { tokens: [{ symbol: 'x', platforms: { ethereum: '0xabc' }, issuer_details: { name: 'xStocks' } }] }
      return {
        tokens: [
          {
            symbol: `${id}x`,
            platforms: { solana: mintOf(id) },
            issuer_details: { id: 'xstocks-ecosystem', name: 'xStocks' },
          },
        ],
      }
    }
    if (path.startsWith('/onchain/simple/networks/solana/token_price/')) {
      const mints = path.split('/').pop()!.split(',')
      const token_prices: Record<string, string | null> = {}
      const total_reserve_in_usd: Record<string, string | null> = {}
      for (const m of mints) {
        if (m in teslaPrices.token_prices) {
          token_prices[m] = teslaPrices.token_prices[m]
          total_reserve_in_usd[m] = teslaPrices.total_reserve_in_usd[m]
          continue
        }
        const thin = (opts.thin ?? []).some((id) => mintOf(id) === m)
        token_prices[m] = '100.5'
        total_reserve_in_usd[m] = thin ? '2000' : '50000'
      }
      return { data: { attributes: { token_prices, total_reserve_in_usd } } }
    }
    if (path === '/derivatives/underlyings') {
      return params.rwa_ids
        .split(',')
        .filter((id) => !(opts.noRef ?? []).includes(id))
        .map((id) => ({ id, current_price: id === 'tesla' ? 405.3325 : 100 }))
    }
    if (path.startsWith('/onchain/networks/solana/tokens/multi/')) return { data: [] }
    throw new Error(`unexpected ${path}`)
  }
  return { get, calls }
}

describe('discovery (issue #47)', () => {
  it('SC-018-01: keeps all 12 stocks with a liquid Solana wrapper and a share price', async () => {
    const cg = fakeCoinGecko({ liquid: 12, noRef: ['no-ref'], offChain: ['eth-only'] })
    const d = await discoverUniverse(cg.get)
    assert.equal(d.entries.length, 12)
    assert.equal(d.entries[0].stock.id, 'tesla')
    assert.equal(d.entries[0].stock.ticker, 'TSLA')
    assert.deepEqual(
      d.entries[0].wrappers.map((w) => w.issuer),
      ['xstocks', 'ondo', 'backpack', 'securitize'],
      'a liquid stock keeps its thin and unpriced wrappers too',
    )
    assert.ok(d.warnings.some((w) => /no-ref: no underlying share price/.test(w)))
    assert.ok(!d.entries.some((e) => e.stock.id === 'eth-only'))
    const r = await scanQuotes(cg.get, async () => ({}), d.entries, new Date('2026-12-05T05:20:37Z'))
    assert.equal(r.quotes.stocks.length, 12)
  })

  it('SC-018-02: a scan of the wider list stays within the stated budget of 2 calls', async () => {
    const cg = fakeCoinGecko({ liquid: 24 })
    const d = await discoverUniverse(cg.get)
    const mints = d.entries.reduce((n, e) => n + e.wrappers.length, 0)
    assert.ok(mints <= DISCOVERY.maxMints)
    cg.calls.length = 0
    const r = await scanQuotes(cg.get, async () => ({}), d.entries, new Date())
    assert.equal(r.calls, cg.calls.length, 'calls are counted honestly')
    assert.equal(r.calls, 2)
    assert.ok(r.calls <= scanBudget(mints))
  })

  it('caps the board at the stock and mint limits', async () => {
    const cg = fakeCoinGecko({ liquid: 40 })
    const d = await discoverUniverse(cg.get)
    assert.equal(d.entries.length, DISCOVERY.maxStocks)
    assert.ok(d.warnings.some((w) => /over the board cap/.test(w)))
  })

  it('SC-018-04: a stock whose only wrapper is under the thin-pool floor leaves the board', async () => {
    const before = await discoverUniverse(fakeCoinGecko({ liquid: 3 }).get)
    assert.ok(before.entries.some((e) => e.stock.id === 'stock-2'))
    // Next day stock-2's only pool is thin: it is not kept, so the next scan has no row for it.
    const cg = fakeCoinGecko({ liquid: 2, thin: ['stock-2'] })
    const after = await discoverUniverse(cg.get)
    assert.deepEqual(
      after.entries.map((e) => e.stock.id),
      ['tesla', 'stock-1'],
    )
    assert.ok(after.warnings.some((w) => /stock-2: no Solana wrapper above the thin-pool floor/.test(w)))
    const r = await scanQuotes(cg.get, async () => ({}), after.entries, new Date())
    assert.ok(!r.quotes.stocks.some((s) => s.id === 'stock-2'))
  })

  it('skips a stock whose wrapper lookup fails and throws only when the stock list fails', async () => {
    const cg = fakeCoinGecko({ liquid: 3 })
    const flaky: CoinGeckoGet = (path, params) =>
      path === '/rwas/stock-1' ? Promise.reject(new Error('CoinGecko /rwas/stock-1 500')) : cg.get(path, params)
    const d = await discoverUniverse(flaky)
    assert.deepEqual(
      d.entries.map((e) => e.stock.id),
      ['tesla', 'stock-2'],
    )
    await assert.rejects(discoverUniverse(() => Promise.reject(new Error('CoinGecko /rwas/markets 429'))))
  })

  it('splits token prices into calls of 100 mints', async () => {
    assert.equal(scanBudget(100), 2)
    assert.equal(scanBudget(101), 3)
    assert.equal(scanBudget(0), 2)
  })
})

describe('discovery under CoinGecko trouble', () => {
  it('aborts (keeping the last universe) when many wrapper lookups fail', async () => {
    const cg = fakeCoinGecko({ liquid: 12 })
    const limited: CoinGeckoGet = (path, params) =>
      /^\/rwas\/stock-[0-9]+$/.test(path) ? Promise.reject(new Error(`CoinGecko ${path} 429`)) : cg.get(path, params)
    await assert.rejects(discoverUniverse(limited), /wrapper lookups failed/)
  })
})

describe('one mint, one stock', () => {
  it('lists a wrapper shared by two CoinGecko stocks only under the first, and drops a stock left with no liquid wrapper', async () => {
    const cg = fakeCoinGecko({ liquid: 3 })
    const shared = (path: string) => path === '/rwas/stock-2'
    const get: CoinGeckoGet = async (path, params) => {
      if (shared(path)) return cg.get('/rwas/stock-1', params) // stock-2 lists stock-1's only mint
      return cg.get(path, params)
    }
    const d = await discoverUniverse(get)
    assert.deepEqual(
      d.entries.map((e) => e.stock.id),
      ['tesla', 'stock-1'],
    )
    const mints = d.entries.flatMap((e) => e.wrappers.map((w) => w.mint))
    assert.equal(new Set(mints).size, mints.length)
    assert.ok(d.warnings.some((w) => /stock-2: .* already listed under another stock/.test(w)))
  })
})
