import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { splitRows, toneOf } from '../board-view.ts'
import { classify, DEFAULT_THRESHOLDS, readGap } from '../gap-engine.ts'
import { referenceOf, SAMPLE_QUOTES } from '../quotes.ts'
import { boardSurface, digestOf } from './board-catalog.ts'
import { CATALOG_ID, figure, figureValue, resolve, validate, type Surface, type WrapperRow } from './contract.ts'

const at = new Date(SAMPLE_QUOTES.generatedAt)
const sampleStocks = SAMPLE_QUOTES.stocks.map((stock) => {
  const ref = referenceOf(stock)
  const rows = stock.wrappers.map((w) => {
    const reading = readGap(w, ref, at)
    return { reading, signals: classify(reading, DEFAULT_THRESHOLDS) }
  })
  return { stock, rows }
})
const sample = () => boardSurface(sampleStocks, DEFAULT_THRESHOLDS, { scannedAt: at, origin: 'sample' })
const firstGapRow = (s: Surface): [string, number, WrapperRow] => {
  for (const [t, st] of Object.entries(s.dataModel.wrappers))
    for (const [i, r] of st.rows.entries()) if (r.gap) return [t, i, r]
  throw new Error('sample has no live gap')
}

describe('board as catalog data (#64)', () => {
  it('the sample board validates with no unknown component (SC-021-01 data)', () => {
    const s = sample()
    assert.equal(s.catalogId, CATALOG_ID)
    assert.deepEqual(validate(s), [])
    assert.equal(Object.keys(s.dataModel.wrappers).length, SAMPLE_QUOTES.stocks.length)
  })

  it('keeps every figure, tone and label the board draws today', () => {
    const s = sample()
    for (const { stock, rows } of sampleStocks) {
      const { live, folded } = splitRows(rows)
      const ordered = [...live, ...folded]
      const table = s.dataModel.wrappers[stock.ticker]
      assert.equal(table.rows.length, ordered.length)
      for (const [i, { reading, signals }] of ordered.entries()) {
        const row = table.rows[i]
        assert.equal(row.symbol, reading.quote.symbol)
        assert.equal(row.tone, toneOf(reading, signals))
        assert.equal(figureValue(s.dataModel, row.gap), reading.gap === null ? null : reading.gap)
        assert.equal(figureValue(s.dataModel, row.price), reading.quote.priceUsd)
        assert.equal(figureValue(s.dataModel, row.pool), reading.quote.reserveUsd)
        assert.equal(row.signals.length, signals.length)
      }
    }
  })

  it('cites each figure to its CoinGecko source and marks the sample synthetic', () => {
    const s = sample()
    const [, , row] = firstGapRow(s)
    const gap = figure(s.dataModel, row.gap)!
    assert.match(gap.id, /^gw:gap:/)
    assert.equal(gap.unit, 'fraction')
    assert.match(gap.derivation ?? '', /price \/ \(share x/)
    const price = figure(s.dataModel, row.price)!
    assert.match(price.endpoint, /^\/onchain\/simple\/networks\/solana\/token_price\//)
    assert.ok(Object.values(s.dataModel.observations).every((o) => o.synthetic))
    const live = boardSurface(sampleStocks, DEFAULT_THRESHOLDS, { scannedAt: at, origin: 'live' })
    assert.ok(Object.values(live.dataModel.observations).every((o) => !o.synthetic))
  })

  it('rejects a figure that is not bound to an observation, naming the field', () => {
    const s = sample()
    const [t, i] = firstGapRow(s)
    ;(s.dataModel.wrappers[t].rows[i] as unknown as { gap: number }).gap = 0.05
    const errs = validate(s)
    assert.ok(
      errs.some((e) => e === `wrappers.${t}.rows[${i}].gap: a figure must bind to an observation`),
      errs.join('\n'),
    )
  })

  it('rejects a binding to an observation that does not exist', () => {
    const s = sample()
    const [t, i, row] = firstGapRow(s)
    delete s.dataModel.observations[figure(s.dataModel, row.gap)!.id]
    assert.ok(validate(s).some((e) => e.startsWith(`wrappers.${t}.rows[${i}].gap: no observation at`)))
  })

  it('rejects an unknown component and a dangling child', () => {
    const s = sample()
    s.components.push({ id: 'x', component: 'FreeText' } as never)
    ;(s.components[0] as { children: string[] }).children.push('nope')
    const errs = validate(s)
    assert.ok(errs.some((e) => e.includes('unknown component "FreeText"')))
    assert.ok(errs.some((e) => e.includes('unknown component id "nope"')))
  })

  it('resolves gauge paths and refuses a gauge on a row with no gap', () => {
    const s = sample()
    const [t, i] = firstGapRow(s)
    s.components.push({ id: 'g', component: 'GapGauge', row: { '@path': `/wrappers/${t}/rows/${i}` } })
    assert.deepEqual(validate(s), [])
    assert.equal(resolve(s.dataModel, `/wrappers/${t}/rows/${i}`), s.dataModel.wrappers[t].rows[i])
    s.dataModel.wrappers[t].rows[i].gap = null
    s.dataModel.wrappers[t].rows[i].tone = 'idle'
    assert.ok(validate(s).some((e) => e.includes('a gauge needs a row with a gap')))
  })

  it('digests are stable and differ by value', () => {
    assert.equal(digestOf(['a', 1]), digestOf(['a', 1]))
    assert.notEqual(digestOf(['a', 1]), digestOf(['a', 2]))
  })
})
