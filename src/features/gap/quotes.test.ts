import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { classify, readGap } from './gap-engine.ts'
import { SAMPLE_QUOTES, parseQuotes, referenceOf } from './quotes.ts'

describe('quotes payload', () => {
  it('accepts the bundled CoinGecko capture and reads it as a weekend board', () => {
    const q = parseQuotes(JSON.parse(JSON.stringify(SAMPLE_QUOTES)))
    const tesla = q.stocks[0]
    const at = new Date(q.generatedAt)
    const readings = tesla.wrappers.map((w) => readGap(w, referenceOf(tesla), at))
    assert.deepEqual(
      readings.map((r) => [r.quote.symbol, r.state, r.session]),
      [
        ['TSLAx', 'ok', 'weekend'],
        ['TSLA', 'ok', 'weekend'],
        ['TSLAon', 'no-price', 'weekend'],
        ['TSLA', 'market-closed', 'weekend'],
      ],
    )
    // TSLAx traded about 1.1% over the reference: no alert at the default 3% threshold.
    assert.equal(Math.round((readings[0].gap ?? 0) * 1000) / 10, 1.1)
    assert.deepEqual(classify(readings[0]), [])
  })

  it('rejects a zero price instead of showing a -100% gap', () => {
    const bad = JSON.parse(JSON.stringify(SAMPLE_QUOTES))
    bad.stocks[0].wrappers[0].priceUsd = 0
    assert.throws(() => parseQuotes(bad), /bad price/)
  })
})
