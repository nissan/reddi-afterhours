import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { loadUniverse, mintStateFromParsed, scanQuotes, type CoinGeckoGet } from './scan.ts'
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
