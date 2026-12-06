import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ALL_STOCKS, planNotifications, snooze } from './alert-plan.ts'
import { DEFAULT_THRESHOLDS } from './gap-engine.ts'
import type { QuotesPayload } from './quotes.ts'
import { ageLabel, widestGaps } from './widest.ts'

const TUE_AFTER = new Date('2026-12-08T22:30:00Z') // Tue 17:30 ET
const w = (symbol: string, priceUsd: number | null, reserveUsd = 250_000) => ({
  issuer: 'xstocks' as const,
  mint: symbol,
  symbol,
  priceUsd,
  sharesPerToken: 1,
  reserveUsd,
})
const board: QuotesPayload = {
  generatedAt: new Date(TUE_AFTER.getTime() - 7 * 60_000).toISOString(),
  attribution: 'Data provided by CoinGecko',
  origin: 'live',
  stocks: [
    {
      id: 'tesla',
      name: 'Tesla',
      ticker: 'TSLA',
      reference: { priceUsd: 100, at: TUE_AFTER.toISOString() },
      wrappers: [w('A', 101), w('B', 96), w('THIN', 130, 2_000), w('NONE', null)],
    },
    {
      id: 'apple',
      name: 'Apple',
      ticker: 'AAPL',
      reference: { priceUsd: 200, at: TUE_AFTER.toISOString() },
      wrappers: [w('C', 205), w('D', 200.2)],
    },
  ],
}

describe('widget rows (UC-007)', () => {
  it('SC-007-01: the 3 widest trusted gaps, widest first, with their age', () => {
    const s = widestGaps(board, TUE_AFTER)
    assert.deepEqual(
      s.rows.map((r) => [r.symbol, Math.round(r.gapPct * 10) / 10]),
      [
        ['B', -4],
        ['C', 2.5],
        ['A', 1],
      ],
    )
    assert.equal(s.ageMin, 7)
    assert.equal(ageLabel(s.ageMin), '7 min ago')
  })

  it('leaves out thin pools and missing prices', () => {
    const symbols = widestGaps(board, TUE_AFTER, 10).rows.map((r) => r.symbol)
    assert.ok(!symbols.includes('THIN') && !symbols.includes('NONE'))
  })

  it('Pause alerts silences every stock for an hour', () => {
    const paused = snooze({}, ALL_STOCKS, TUE_AFTER)
    assert.equal(planNotifications(board, DEFAULT_THRESHOLDS, {}, paused, TUE_AFTER).notifications.length, 0)
    assert.ok(planNotifications(board, DEFAULT_THRESHOLDS, {}, {}, TUE_AFTER).notifications.length > 0)
  })
})
