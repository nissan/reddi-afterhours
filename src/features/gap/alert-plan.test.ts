import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { planNotifications, snooze, SNOOZE_MS } from './alert-plan.ts'
import { DEFAULT_THRESHOLDS } from './gap-engine.ts'
import type { QuotesPayload } from './quotes.ts'

const TUE_AFTER = new Date('2026-12-08T22:30:00Z') // Tue 17:30 ET

function board(
  o: { price?: number; reserve?: number; issuer?: 'xstocks' | 'securitize'; origin?: 'live' | 'sample' } = {},
): QuotesPayload {
  return {
    generatedAt: TUE_AFTER.toISOString(),
    attribution: 'Data provided by CoinGecko',
    origin: o.origin ?? 'live',
    stocks: [
      {
        id: 'tesla',
        name: 'Tesla',
        ticker: 'TSLA',
        reference: { priceUsd: 400, at: TUE_AFTER.toISOString() },
        wrappers: [
          {
            issuer: o.issuer ?? 'xstocks',
            mint: 'XsDoVfq',
            symbol: 'TSLAx',
            priceUsd: o.price ?? 416, // +4%
            sharesPerToken: 1,
            reserveUsd: o.reserve ?? 250_000,
          },
        ],
      },
    ],
  }
}

describe('push alert planning (UC-006)', () => {
  it('SC-006-01: one risk alert with the gap, session and attribution', () => {
    const { notifications } = planNotifications(board(), DEFAULT_THRESHOLDS, {}, {}, TUE_AFTER)
    assert.equal(notifications.length, 1)
    const [n] = notifications
    assert.equal(n.channel, 'risk')
    assert.match(n.title, /TSLAx \(xStocks\) \+4\.00% gap/)
    assert.match(n.body, /redemption is open/)
    assert.match(n.body, /Data provided by CoinGecko/)
  })

  it('fires once, then stays latched on the next scan', () => {
    const first = planNotifications(board(), DEFAULT_THRESHOLDS, {}, {}, TUE_AFTER)
    const later = new Date(TUE_AFTER.getTime() + 5 * 60_000)
    const second = planNotifications(board(), DEFAULT_THRESHOLDS, first.memory, {}, later)
    assert.equal(second.notifications.length, 0)
  })

  it('SC-006-02: Snooze 1h silences that stock for an hour, and only then', () => {
    const s = snooze({}, 'tesla', TUE_AFTER)
    const in30 = new Date(TUE_AFTER.getTime() + 30 * 60_000)
    assert.equal(planNotifications(board(), DEFAULT_THRESHOLDS, {}, s, in30).notifications.length, 0)
    const in61 = new Date(TUE_AFTER.getTime() + SNOOZE_MS + 60_000)
    assert.equal(planNotifications(board(), DEFAULT_THRESHOLDS, {}, s, in61).notifications.length, 1)
  })

  it('a snoozed gap does not replay when the snooze ends', () => {
    const s = snooze({}, 'tesla', TUE_AFTER)
    const during = planNotifications(board(), DEFAULT_THRESHOLDS, {}, s, TUE_AFTER)
    const after = new Date(TUE_AFTER.getTime() + SNOOZE_MS + 60_000)
    assert.equal(planNotifications(board(), DEFAULT_THRESHOLDS, during.memory, s, after).notifications.length, 0)
  })

  it('SC-006-03: thin pool and Securitize outside quoted hours stay quiet', () => {
    const thin = board({ price: 424, reserve: 5_000 }) // +6% on a $5k pool
    assert.equal(planNotifications(thin, DEFAULT_THRESHOLDS, {}, {}, TUE_AFTER).notifications.length, 0)
    const overnight = new Date('2026-12-09T03:00:00Z') // Tue 22:00 ET
    const closed = board({ price: 424, issuer: 'securitize' })
    assert.equal(planNotifications(closed, DEFAULT_THRESHOLDS, {}, {}, overnight).notifications.length, 0)
  })

  it('never pages from the bundled sample board', () => {
    assert.equal(
      planNotifications(board({ origin: 'sample' }), DEFAULT_THRESHOLDS, {}, {}, TUE_AFTER).notifications.length,
      0,
    )
  })

  it('a buy-in alert goes to its own channel', () => {
    const cheap = board({ price: 388 }) // -3%, under the default 2% band
    const { notifications } = planNotifications(cheap, DEFAULT_THRESHOLDS, {}, {}, TUE_AFTER)
    const buy = notifications.find((n) => n.channel === 'buy-in')
    assert.ok(buy)
    assert.match(buy.title, /fair-value band/)
  })
})

describe('pinned stocks drive alerts (issue #47)', () => {
  const two = (): QuotesPayload => {
    const b = board()
    const tsla = b.stocks[0]
    const nvda = {
      ...tsla,
      id: 'nvidia',
      name: 'Nvidia',
      ticker: 'NVDA',
      wrappers: tsla.wrappers.map((w) => ({ ...w, mint: 'NVDAx', symbol: 'NVDAx' })),
    }
    return { ...b, stocks: [tsla, nvda] }
  }
  it('SC-018-03: with only Tesla pinned, Nvidia crossing the risk threshold sends no alert', () => {
    const { notifications } = planNotifications(two(), DEFAULT_THRESHOLDS, {}, {}, TUE_AFTER, {}, ['tesla'])
    assert.deepEqual(
      notifications.map((n) => n.stockId),
      ['tesla'],
    )
  })
  it('pinning later does not replay a gap that was already open', () => {
    const quiet = planNotifications(two(), DEFAULT_THRESHOLDS, {}, {}, TUE_AFTER, {}, ['tesla'])
    const later = new Date(TUE_AFTER.getTime() + 5 * 60_000)
    const both = planNotifications(two(), DEFAULT_THRESHOLDS, quiet.memory, {}, later, {}, ['tesla', 'nvidia'])
    assert.equal(both.notifications.length, 0)
  })
  it('no pins means no alerts; no pin list means every stock', () => {
    assert.equal(planNotifications(two(), DEFAULT_THRESHOLDS, {}, {}, TUE_AFTER, {}, []).notifications.length, 0)
    assert.equal(planNotifications(two(), DEFAULT_THRESHOLDS, {}, {}, TUE_AFTER).notifications.length, 2)
  })
})
