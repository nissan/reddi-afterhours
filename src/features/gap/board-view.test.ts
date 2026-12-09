import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  barGeometry,
  heroOf,
  matchesQuery,
  shortName,
  sessionTone,
  sortByWidest,
  splitRows,
  titleSize,
  toneOf,
  widestGap,
} from './board-view.ts'
import { classify, DEFAULT_THRESHOLDS, readGap } from './gap-engine.ts'

const TUE_AFTER = new Date('2026-12-08T22:30:00Z') // Tue 17:30 ET, after hours
const ref = { priceUsd: 100, at: TUE_AFTER }
const q = (symbol: string, priceUsd: number | null, reserveUsd = 250_000) => ({
  issuer: 'xstocks' as const,
  mint: symbol,
  symbol,
  priceUsd,
  sharesPerToken: 1,
  reserveUsd,
})
const row = (symbol: string, price: number | null, reserve?: number) => {
  const reading = readGap(q(symbol, price, reserve), ref, TUE_AFTER)
  return { reading, signals: classify(reading, DEFAULT_THRESHOLDS) }
}

describe('board view', () => {
  it('colours by meaning: risk, in-band discount, plain premium, no data', () => {
    const risk = row('R', 105)
    const band = row('B', 97.5)
    const premium = row('P', 101)
    const none = row('N', null)
    assert.equal(toneOf(risk.reading, risk.signals), 'risk')
    assert.equal(toneOf(band.reading, band.signals), 'band')
    assert.equal(toneOf(premium.reading, premium.signals), 'premium')
    assert.equal(toneOf(none.reading, none.signals), 'idle')
  })

  it('folds rows without a usable price and sorts live rows widest first', () => {
    const { live, folded } = splitRows([row('S', 100.5), row('N', null), row('W', 98), row('T', 130, 2_000)])
    assert.deepEqual(
      live.map((r) => r.reading.quote.symbol),
      ['W', 'S'],
    )
    assert.deepEqual(folded.map((r) => r.reading.quote.symbol).sort(), ['N', 'T'])
  })

  it('picks the widest trusted gap across stocks as the hero', () => {
    const hero = heroOf([
      { stock: 'tesla', rows: [row('A', 101)] },
      { stock: 'nvidia', rows: [row('B', 104.6), row('THIN', 140, 2_000)] },
    ])
    assert.equal(hero?.stock, 'nvidia')
    assert.equal(hero?.row.reading.quote.symbol, 'B')
    assert.equal(heroOf([{ stock: 'x', rows: [row('N', null)] }]), null)
  })

  it('centres the bar on the share price and clips gaps past its scale', () => {
    const g = barGeometry(0, DEFAULT_THRESHOLDS)
    assert.equal(g.marker, 0.5)
    assert.ok(g.riskLow < g.bandLow && g.bandLow < 0.5 && g.riskHigh > 0.5)
    assert.equal(barGeometry(0.5, DEFAULT_THRESHOLDS).marker, 1)
    assert.equal(barGeometry(0.5, DEFAULT_THRESHOLDS).clipped, true)
  })

  it('tones the session chip', () => {
    assert.equal(sessionTone('regular'), 'open')
    assert.equal(sessionTone('after'), 'extended')
    assert.equal(sessionTone('weekend'), 'closed')
  })
})

describe('long board (issue #47)', () => {
  const stock = (name: string, rows: ReturnType<typeof row>[]) => ({
    stock: { name, ticker: name.slice(0, 4).toUpperCase() },
    rows,
  })
  it('SC-018-01: sorts stocks by widest trusted gap, stocks with no live gap last by name', () => {
    const sorted = sortByWidest([
      stock('Apple', [row('A', 100.5)]),
      stock('Zeta', [row('Z', null)]),
      stock('Nvidia', [row('N1', 98), row('N2', 103)]),
      stock('Beta', [row('B', 101, 500)]), // thin pool: not a trusted gap
      stock('Tesla', [row('T', 101)]),
    ])
    assert.deepEqual(
      sorted.map((s) => s.stock.name),
      ['Nvidia', 'Tesla', 'Apple', 'Beta', 'Zeta'],
    )
    assert.equal(widestGap([row('X', null)]), null)
  })
  it('searches ticker and name, case-insensitively', () => {
    assert.ok(matchesQuery({ ticker: 'TSLA', name: 'Tesla' }, 'tsl'))
    assert.ok(matchesQuery({ ticker: 'NVDA', name: 'Nvidia' }, ' NVID '))
    assert.ok(matchesQuery({ ticker: 'NVDA', name: 'Nvidia' }, ''))
    assert.ok(!matchesQuery({ ticker: 'AAPL', name: 'Apple' }, 'tes'))
  })
})

describe('shortName (SC-023-02, SC-023-03)', () => {
  it('drops legal suffixes and share classes', () => {
    assert.equal(shortName('Alphabet Inc. Class A'), 'Alphabet')
    assert.equal(shortName('NVIDIA Corporation'), 'NVIDIA')
    assert.equal(shortName('Alibaba Group Holding Limited'), 'Alibaba')
    assert.equal(shortName('Taiwan Semiconductor Manufacturing Company Limited'), 'Taiwan Semiconductor')
    assert.equal(shortName('Taiwan Semiconductor Manufacturing ADR'), 'Taiwan Semiconductor')
    assert.equal(shortName('Berkshire Hathaway Inc. (Class B)'), 'Berkshire Hathaway')
    assert.equal(shortName('Shell plc'), 'Shell')
  })
  it('handles the live board names (9 Dec)', () => {
    assert.equal(shortName('Taiwan Semiconductor Manufacturing - ADR'), 'Taiwan Semiconductor')
    assert.equal(shortName('SK Hynix - ADR'), 'SK Hynix')
    assert.equal(shortName('Alphabet Class A'), 'Alphabet')
    assert.equal(shortName('Circle Internet Group'), 'Circle Internet')
    assert.equal(shortName('Hims & Hers Health'), 'Hims & Hers Health')
    assert.equal(shortName('BitMine Immersion Technologies'), 'BitMine Immersion Technologies')
    assert.equal(titleSize(shortName('BitMine Immersion Technologies')), 'sm')
  })
  it('drops a leading "The"', () => {
    assert.equal(shortName('The Walt Disney Company'), 'Walt Disney')
  })
  it('leaves short names and inner words alone', () => {
    assert.equal(shortName('Tesla'), 'Tesla')
    assert.equal(shortName('Coinbase Global'), 'Coinbase Global')
    assert.equal(shortName('Incyte'), 'Incyte')
    assert.equal(shortName('Coca-Cola'), 'Coca-Cola')
  })
  it('never returns an empty title', () => {
    assert.equal(shortName('Inc.'), 'Inc.')
    assert.equal(shortName('The Group'), 'Group')
  })
})

describe('titleSize (SC-023-01, SC-023-03)', () => {
  it('keeps short names at full size and steps long ones down', () => {
    assert.equal(titleSize('Tesla'), 'lg')
    assert.equal(titleSize('Microsoft'), 'lg')
    assert.equal(titleSize('Berkshire Hathaway'), 'md')
    assert.equal(titleSize('Taiwan Semiconductor'), 'md')
    assert.equal(titleSize('Taiwan Semiconductor Manufacturing'), 'sm')
  })
})
