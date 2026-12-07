import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { barGeometry, heroOf, sessionTone, splitRows, toneOf } from './board-view.ts'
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
