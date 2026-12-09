import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as local from '../board-view.ts'
import { classify, DEFAULT_THRESHOLDS, readGap } from '../gap-engine.ts'
import { referenceOf, SAMPLE_QUOTES } from '../quotes.ts'
import { boardModel, digestOf, stockSurface } from './board-catalog.ts'
import {
  barGeometry,
  CATALOG_ID,
  figure,
  figureValue,
  gapValue,
  resolve,
  thresholdsOf,
  toneOf,
  type DataModel,
  type WrapperRow,
} from './contract.ts'
import { check } from './check.ts'
import { CATALOG_ID as VENDORED_ID, resolve as vendoredResolve } from '../../../vendor/reddi-ui/index.ts'

const at = new Date(SAMPLE_QUOTES.generatedAt)
const sampleStocks = SAMPLE_QUOTES.stocks.map((stock) => {
  const ref = referenceOf(stock)
  const rows = stock.wrappers.map((w) => {
    const reading = readGap(w, ref, at)
    return { reading, signals: classify(reading, DEFAULT_THRESHOLDS) }
  })
  return { stock, rows }
})
const sample = () => boardModel(sampleStocks, DEFAULT_THRESHOLDS, { scannedAt: at, origin: 'sample' })
const firstGapRow = (m: DataModel): [string, number, WrapperRow] => {
  for (const [t, st] of Object.entries(m.wrappers)) for (const [i, r] of st.rows.entries()) if (r.gap) return [t, i, r]
  throw new Error('sample has no live gap')
}

describe('board as catalog data (#64)', () => {
  it('every stock on the sample board passes the catalog checks (SC-021-01 data)', () => {
    const m = sample()
    assert.equal(Object.keys(m.wrappers).length, SAMPLE_QUOTES.stocks.length)
    for (const ticker of Object.keys(m.wrappers)) {
      const s = stockSurface(m, ticker)
      assert.equal(s.catalogId, CATALOG_ID)
      assert.deepEqual(check(s), [], ticker)
    }
  })

  it('keeps every figure, tone, label and row order the board draws today', () => {
    const m = sample()
    for (const { stock, rows } of sampleStocks) {
      const { live, folded } = local.splitRows(rows)
      const ordered = [...live, ...folded]
      const table = m.wrappers[stock.ticker]
      assert.equal(table.rows.length, ordered.length)
      for (const [i, { reading, signals }] of ordered.entries()) {
        const row = table.rows[i]
        assert.equal(row.symbol, reading.quote.symbol)
        assert.equal(row.tone, local.toneOf(reading, signals))
        assert.equal(gapValue(m, row.gap), reading.gap)
        assert.equal(figureValue(m, row.price), reading.quote.priceUsd)
        assert.equal(figureValue(m, row.pool), reading.quote.reserveUsd)
        assert.equal(row.signals.length, signals.length)
      }
    }
  })

  it("the package's helpers match the app's (moved in unchanged)", () => {
    for (const { rows } of sampleStocks)
      for (const { reading, signals } of rows) {
        assert.equal(toneOf(reading, signals), local.toneOf(reading, signals))
        if (reading.gap !== null)
          assert.deepEqual(
            barGeometry(reading.gap, thresholdsOf({ riskPct: 3, bandPct: 2 })),
            local.barGeometry(reading.gap, DEFAULT_THRESHOLDS),
          )
      }
  })

  it('cites each figure to its CoinGecko source and marks the sample synthetic', () => {
    const m = sample()
    const [, , row] = firstGapRow(m)
    const gap = figure(m, row.gap)!
    assert.match(gap.id, /^gw:gap:/)
    assert.equal(gap.unit, 'fraction')
    assert.match(gap.derivation ?? '', /price \/ \(share x/)
    assert.match(figure(m, row.price)!.endpoint, /^\/onchain\/simple\/networks\/solana\/token_price\//)
    assert.ok(Object.values(m.observations).every((o) => o.synthetic))
    const live = boardModel(sampleStocks, DEFAULT_THRESHOLDS, { scannedAt: at, origin: 'live' })
    assert.ok(Object.values(live.observations).every((o) => !o.synthetic))
  })

  it('reads a gap given in bps or percent as a fraction', () => {
    const m = sample()
    const [, , row] = firstGapRow(m)
    const o = figure(m, row.gap)!
    const g = Number(o.exact)
    m.observations[o.id] = { ...o, unit: 'bps', exact: String(g * 10_000) }
    assert.ok(Math.abs(gapValue(m, row.gap)! - g) < 1e-12)
    m.observations[o.id] = { ...o, unit: 'percent', exact: String(g * 100) }
    assert.ok(Math.abs(gapValue(m, row.gap)! - g) < 1e-12)
  })

  it('rejects a figure that is not bound to an observation, naming the field', () => {
    const m = sample()
    const [t, i] = firstGapRow(m)
    ;(m.wrappers[t].rows[i] as unknown as { gap: number }).gap = 0.05
    const errs = check(stockSurface(m, t))
    assert.ok(
      errs.some((e) => e.startsWith(`wrappers.${t}.rows.${i}.gap: must be bound`)),
      errs.join('\n'),
    )
  })

  it('rejects a binding to an observation that was not collected', () => {
    const m = sample()
    const [t, i, row] = firstGapRow(m)
    delete m.observations[figure(m, row.gap)!.id]
    assert.ok(check(stockSurface(m, t)).some((e) => e.startsWith(`wrappers.${t}.rows.${i}.gap: observation`)))
  })

  it('rejects an unknown component, a stock that is not on the board and a missing root', () => {
    const m = sample()
    const [t] = firstGapRow(m)
    const s = stockSurface(m, t)
    s.components.push({ id: 'x', component: 'FreeText' } as never)
    assert.ok(check(s).some((e) => e.includes('"FreeText" is not in the catalog')))
    assert.ok(check(stockSurface(m, 'NOPE')).some((e) => e.includes('/wrappers/NOPE names nothing')))
    const noRoot = stockSurface(m, t)
    noRoot.components[0] = { ...noRoot.components[0], id: 'table' }
    assert.ok(check(noRoot).some((e) => e.includes('no component with id "root"')))
  })

  it('resolves row paths for a gauge', () => {
    const m = sample()
    const [t, i] = firstGapRow(m)
    assert.equal(resolve(m, `/wrappers/${t}/rows/${i}`), m.wrappers[t].rows[i])
  })

  it('the zod-free catalog id and resolve match the vendored ones', () => {
    assert.equal(CATALOG_ID, VENDORED_ID)
    const m = sample()
    for (const p of ['/', '/wrappers', '/observations/nope', 'x', `/wrappers/${Object.keys(m.wrappers)[0]}/rows/0`])
      assert.equal(resolve(m, p), vendoredResolve(m, p), p)
  })

  it('digests are stable and differ by value', () => {
    assert.equal(digestOf(['a', 1]), digestOf(['a', 1]))
    assert.notEqual(digestOf(['a', 1]), digestOf(['a', 2]))
  })
})
