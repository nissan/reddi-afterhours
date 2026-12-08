import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { planNotifications } from './alert-plan.ts'
import { DEFAULT_THRESHOLDS } from './gap-engine.ts'
import { SAMPLE_QUOTES, type QuotesPayload } from './quotes.ts'
import { planTestAlert, TEST_ALERT_ID } from './test-alert.ts'

const TUE_AFTER = new Date('2026-12-08T22:30:00Z') // Tue 17:30 ET

function board(prices: { xs: number | null; bp: number | null }, origin: 'live' | 'sample' = 'live'): QuotesPayload {
  return {
    generatedAt: TUE_AFTER.toISOString(),
    attribution: 'Data provided by CoinGecko',
    origin,
    stocks: [
      {
        id: 'tesla',
        name: 'Tesla',
        ticker: 'TSLA',
        reference: { priceUsd: 400, at: TUE_AFTER.toISOString() },
        wrappers: [
          {
            issuer: 'xstocks',
            mint: 'XsDoVfq',
            symbol: 'TSLAx',
            priceUsd: prices.xs,
            sharesPerToken: 1,
            reserveUsd: 250_000,
          },
          {
            issuer: 'backpack',
            mint: 'TSLAqBb',
            symbol: 'TSLA',
            priceUsd: prices.bp,
            sharesPerToken: 1,
            reserveUsd: 250_000,
          },
        ],
      },
    ],
  }
}

describe('test alert on demand (UC-017)', () => {
  it('SC-017-01: labelled "Test alert", shows the widest gap, its session and CoinGecko', () => {
    const n = planTestAlert(board({ xs: 401, bp: 397 }), TUE_AFTER) // +0.25% and -0.75%
    assert.equal(n.id, TEST_ALERT_ID)
    assert.equal(n.channel, 'risk')
    assert.equal(n.test, true)
    assert.match(n.title, /^Test alert · TSLA: TSLA \(Backpack\) -0\.75% gap$/)
    assert.match(n.body, /after hours/)
    assert.match(n.body, /Data provided by CoinGecko/)
    assert.doesNotMatch(n.title, /Sample/)
  })

  it('fires even when no gap crosses the threshold (the case a judge is in)', () => {
    const { notifications } = planNotifications(board({ xs: 401, bp: 399 }), DEFAULT_THRESHOLDS, {}, {}, TUE_AFTER)
    assert.equal(notifications.length, 0)
    assert.match(planTestAlert(board({ xs: 401, bp: 399 }), TUE_AFTER).title, /^Test alert · /)
  })

  it('SC-017-02: leaves the real latch and cooldown exactly as they were', () => {
    const hot = board({ xs: 416, bp: 399 }) // +4% latches a real risk alert
    const first = planNotifications(hot, DEFAULT_THRESHOLDS, {}, {}, TUE_AFTER)
    assert.equal(first.notifications.length, 1)
    const before = structuredClone(first.memory)
    const later = new Date(TUE_AFTER.getTime() + 5 * 60_000)
    const control = planNotifications(hot, DEFAULT_THRESHOLDS, first.memory, {}, later)
    planTestAlert(hot, later)
    const after = planNotifications(hot, DEFAULT_THRESHOLDS, first.memory, {}, later)
    assert.deepEqual(first.memory, before)
    assert.deepEqual(after, control)
    assert.equal(after.notifications.length, 0) // still latched: the test did not re-arm it
    assert.notEqual(planTestAlert(hot, later).id, first.notifications[0].id)
  })

  it('SC-017-04: the bundled sample is always labelled "Sample data"', () => {
    const n = planTestAlert(SAMPLE_QUOTES, TUE_AFTER)
    assert.match(n.title, /^Test alert · Sample data · TSLA: /)
    // Read as of the capture (Saturday), not now.
    assert.match(n.body, /weekend/)
  })

  it('says so when nothing on the board is priced', () => {
    const n = planTestAlert(board({ xs: null, bp: null }), TUE_AFTER)
    assert.match(n.title, /no priced wrapper right now/)
    assert.match(n.body, /Data provided by CoinGecko/)
  })
})
