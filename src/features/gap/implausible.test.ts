// #80: CoinGecko's onchain price for Backpack's SKHY read $110,112.68 on 10 Dec 2026 07:00 UTC while
// every pool traded near $133. These tests pin the guard that keeps such prices off the hero,
// alerts and history, and the anomaly record that lets us judge whether any of them are real.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { actGate } from './act.ts'
import { heroOf } from './board-view.ts'
import { classify, DEFAULT_THRESHOLDS, readGap, screenImplausible, type WrapperQuote } from './gap-engine.ts'
import { outcomesForOpen, type ScanRow } from './history.ts'
import { parseQuotes, referenceOf, type QuotesPayload } from './quotes.ts'
import { scanQuotes, type CoinGeckoGet, type UniverseEntry } from './scan.ts'
import { foldedLabel } from './ui/gap-format.ts'
import { widestGaps } from './widest.ts'

const AT = new Date('2026-12-10T07:00:00.391Z') // Wed 02:00 ET, overnight
const REF = 132.112

// The live 10 Dec readings, as GapWatch /quotes served them.
const SKHYX: WrapperQuote = {
  issuer: 'xstocks',
  mint: 'XsnhgGRQwhExfS2bmWzR6EYddKGPRGDEjeJsatkmKqU',
  symbol: 'SKHYX',
  priceUsd: 133.41836853363233,
  sharesPerToken: 1.0098313374314054,
  reserveUsd: 2085.217070167008,
}
const SKHY: WrapperQuote = {
  issuer: 'backpack',
  mint: 'SKHYhSjuRWHgikq8eRKbtBbpABgJSkd7ytQV14i9EQ3',
  symbol: 'SKHY',
  priceUsd: 110112.67937590065,
  sharesPerToken: 1.0093674999806475,
  reserveUsd: 1766752.7303742145,
}
const deep = (o: Partial<WrapperQuote>): WrapperQuote => ({ ...SKHYX, reserveUsd: 500_000, ...o })

function board(wrappers: WrapperQuote[], at = AT, ref = REF): QuotesPayload {
  return {
    generatedAt: at.toISOString(),
    attribution: 'Data provided by CoinGecko',
    origin: 'live',
    stocks: [
      {
        id: 'sk-hynix',
        name: 'SK Hynix - ADR',
        ticker: 'SKHY',
        reference: { priceUsd: ref, at: at.toISOString() },
        wrappers: wrappers.map((w) => ({ ...w })),
      },
      {
        id: 'nebius',
        name: 'Nebius',
        ticker: 'NBIS',
        reference: { priceUsd: 101.23, at: at.toISOString() },
        wrappers: [
          {
            issuer: 'backpack',
            mint: 'NBIS1',
            symbol: 'NBIS',
            priceUsd: 103.53,
            sharesPerToken: 1,
            reserveUsd: 50_000,
          },
        ],
      },
    ],
  }
}

describe('implausible prices (#80)', () => {
  it('marks the 10 Dec SKHY reading suspect and keeps its raw price', () => {
    const [x, b] = screenImplausible([SKHYX, SKHY], REF)
    assert.equal(x, SKHYX) // untouched
    assert.equal(b.priceUsd, null)
    assert.equal(b.suspect?.priceUsd, 110112.67937590065)
    assert.equal(b.suspect?.reason, 'implausible-gap')
    assert.ok(b.suspect!.gapPct > 82_000)
    const r = readGap(b, { priceUsd: REF, at: AT }, AT)
    assert.equal(r.state, 'suspect')
    assert.equal(r.gap, null)
    assert.deepEqual(classify(r), [])
    assert.equal(actGate(r, DEFAULT_THRESHOLDS, 'buy').ok, false)
    assert.equal(
      foldedLabel(r),
      'price set aside: CoinGecko quoted $110,112.68 a token, +82,474% against the share, and no other liquid wrapper trades near it',
    )
  })

  it('is idempotent', () => {
    const once = screenImplausible([SKHYX, SKHY], REF)
    assert.deepEqual(screenImplausible(once, REF), once)
  })

  it('keeps a wide gap when another liquid wrapper agrees (a real dislocation)', () => {
    const a = deep({ mint: 'A', priceUsd: REF * 1.3 })
    const b = deep({ mint: 'B', priceUsd: REF * 1.32, sharesPerToken: 1 })
    const out = screenImplausible([{ ...a, sharesPerToken: 1 }, b], REF)
    assert.ok(out.every((w) => w.priceUsd !== null && !w.suspect))
  })

  it('does not let a thin pool back up a glitch', () => {
    const glitch = deep({ mint: 'A', priceUsd: REF * 2, sharesPerToken: 1 })
    const thin = deep({ mint: 'B', priceUsd: REF * 2, sharesPerToken: 1, reserveUsd: 500 })
    const [g] = screenImplausible([glitch, thin], REF)
    assert.equal(g.priceUsd, null)
  })

  it('leaves gaps within the bound, thin pools and unpriced wrappers alone', () => {
    const near = deep({ mint: 'A', priceUsd: REF * 1.2, sharesPerToken: 1 })
    const thin = deep({ mint: 'B', priceUsd: REF * 1.7, sharesPerToken: 1, reserveUsd: 1_000 })
    const none = deep({ mint: 'C', priceUsd: null })
    assert.deepEqual(screenImplausible([near, thin, none], REF), [near, thin, none])
  })

  it('flags a single-wrapper stock that falls apart too (downside)', () => {
    const [w] = screenImplausible([deep({ mint: 'A', priceUsd: REF * 0.5, sharesPerToken: 1 })], REF)
    assert.equal(w.suspect?.gapPct, -50)
  })

  it('keeps the glitch out of the hero and the widget when an old backend sends it raw', () => {
    const q = parseQuotes(board([SKHYX, SKHY]))
    const stocks = q.stocks.map((s) => ({
      stock: s,
      rows: s.wrappers.map((w) => {
        const reading = readGap(w, referenceOf(s), AT)
        return { reading, signals: classify(reading) }
      }),
    }))
    const hero = heroOf(stocks)
    assert.equal(hero?.row.reading.quote.symbol, 'NBIS')
    assert.deepEqual(
      widestGaps(q, AT).rows.map((r) => r.symbol),
      ['NBIS'],
    )
  })

  it('rejects a malformed suspect field', () => {
    const bad = board([{ ...SKHY, suspect: { priceUsd: -1, gapPct: 1, reason: 'implausible-gap' } }])
    assert.throws(() => parseQuotes(bad), /bad suspect price/)
    const priced = board([{ ...SKHY, suspect: { priceUsd: 5, gapPct: 1, reason: 'implausible-gap' } }])
    assert.throws(() => parseQuotes(priced), /bad suspect price/)
  })

  it('keeps stored glitches out of the similar-gap history', () => {
    // Tue 8 Dec close, overnight glitch, Wed 9 Dec open + 30 min check. Backpack quotes overnight.
    const scans: ScanRow[] = [
      { at: new Date('2026-12-08T20:55:00Z'), payload: board([SKHYX, { ...SKHY, priceUsd: 133 }]) },
      { at: new Date('2026-12-09T07:00:00Z'), payload: board([SKHYX, SKHY]) },
      { at: new Date('2026-12-09T15:00:00Z'), payload: board([SKHYX, { ...SKHY, priceUsd: 133 }]) },
    ]
    const out = outcomesForOpen(scans, '2026-12-09')
    assert.ok(!out.some((o) => Math.abs(o.peakGapPct) > 25), JSON.stringify(out))
  })

  it('scan holds the price off the board and records an anomaly', async () => {
    const universe: UniverseEntry[] = [
      {
        stock: { id: 'sk-hynix', name: 'SK Hynix - ADR', ticker: 'SKHY' },
        wrappers: [
          { issuer: 'xstocks', mint: SKHYX.mint, symbol: 'SKHYX' },
          { issuer: 'backpack', mint: SKHY.mint, symbol: 'SKHY' },
        ],
      },
    ]
    const get: CoinGeckoGet = async (path) => {
      if (path === '/derivatives/underlyings') return [{ id: 'sk-hynix', current_price: REF }]
      return {
        data: {
          attributes: {
            token_prices: { [SKHYX.mint]: String(SKHYX.priceUsd), [SKHY.mint]: String(SKHY.priceUsd) },
            total_reserve_in_usd: { [SKHYX.mint]: '2085.2', [SKHY.mint]: '1766752.7' },
          },
        },
      }
    }
    const r = await scanQuotes(get, async () => ({}), universe, AT)
    if (r.quotes.stocks.length === 0) assert.fail(`no stock: ${r.warnings.join('; ')}`)
    const w = r.quotes.stocks[0].wrappers.find((x) => x.symbol === 'SKHY')!
    assert.equal(w.priceUsd, null)
    assert.equal(r.anomalies.length, 1)
    const a = r.anomalies[0]
    assert.equal(a.mint, SKHY.mint)
    assert.equal(a.session, 'overnight')
    assert.equal(a.priceUsd, SKHY.priceUsd)
    assert.equal(a.referenceUsd, REF)
    assert.equal(a.peerShareUsd.length, 1)
    assert.match(r.warnings.join('\n'), /SKHY price .* implausible/)
    parseQuotes(r.quotes) // the stored payload still validates
  })
})
