import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  type GapReading,
  type Reference,
  type WrapperQuote,
  ISSUERS,
  classify,
  nextAlerts,
  readGap,
  sessionAt,
} from './gap-engine.ts'

// Times in UTC. 5 Dec 2026 is a Saturday; New York is UTC-5 in December.
const SAT = new Date('2026-12-05T18:00:00Z')
const TUE_AFTER = new Date('2026-12-08T22:30:00Z') // Tue 17:30 ET
const TUE_OVERNIGHT = new Date('2026-12-09T03:00:00Z') // Tue 22:00 ET
const TUE_REGULAR = new Date('2026-12-08T16:00:00Z') // Tue 11:00 ET

const quote = (o: Partial<WrapperQuote> = {}): WrapperQuote => ({
  issuer: 'xstocks',
  mint: 'XsDoVfq',
  symbol: 'TSLAx',
  priceUsd: 400,
  sharesPerToken: 1,
  reserveUsd: 250_000,
  ...o,
})
const ref = (priceUsd = 400, at = TUE_AFTER): Reference => ({ priceUsd, at })
const pct = (r: GapReading) => Math.round((r.gap ?? NaN) * 10_000) / 100

describe('session calendar', () => {
  it('labels weekend, holiday and each weekday session in New York time', () => {
    assert.equal(sessionAt(SAT).session, 'weekend')
    assert.equal(sessionAt(new Date('2026-12-06T02:00:00Z')).session, 'weekend') // Sat 21:00 ET
    assert.equal(sessionAt(new Date('2026-12-07T01:30:00Z')).session, 'overnight') // Sun 20:30 ET
    assert.equal(sessionAt(new Date('2026-12-08T13:00:00Z')).session, 'pre') // Tue 08:00 ET
    assert.equal(sessionAt(TUE_REGULAR).session, 'regular')
    assert.equal(sessionAt(TUE_AFTER).session, 'after')
    assert.equal(sessionAt(TUE_OVERNIGHT).session, 'overnight')
    assert.equal(sessionAt(new Date('2026-12-12T01:30:00Z')).session, 'weekend') // Fri 20:30 ET
    assert.deepEqual(sessionAt(new Date('2026-12-25T16:00:00Z')), { session: 'holiday', holiday: 'Christmas Day' })
  })
})

describe('gap reading', () => {
  it('@SC-002-01 scales a split-adjusted wrapper', () => {
    // One token stands for half a share after a 2-for-1 multiplier, so half the share price is fair.
    const r = readGap(quote({ priceUsd: 200, sharesPerToken: 0.5 }), ref(400), TUE_AFTER)
    assert.equal(r.state, 'ok')
    assert.equal(pct(r), 0)
  })

  it('@SC-002-02 marks a thin pool and raises no buy-in alert', () => {
    const r = readGap(quote({ priceUsd: 380, reserveUsd: 4_000 }), ref(400), TUE_AFTER)
    assert.equal(r.state, 'thin')
    assert.deepEqual(classify(r), [])
    assert.equal(readGap(quote({ reserveUsd: null }), ref(), TUE_AFTER).state, 'thin')
  })

  it('@SC-002-04 labels a stale reference as the last close with its time', () => {
    const closeAt = new Date('2026-12-08T21:00:00Z')
    const r = readGap(quote(), ref(400, closeAt), TUE_OVERNIGHT)
    assert.deepEqual(r.reference, { label: 'last-close', at: closeAt })
    assert.equal(readGap(quote(), ref(400, TUE_AFTER), TUE_AFTER).reference.label, 'live')
  })

  it('a reference stamped at scan time on a weekend is still the last close (Fri 16:00 ET)', () => {
    const r = readGap(quote(), ref(400, SAT), SAT)
    assert.equal(r.reference.label, 'last-close')
    assert.equal(r.reference.at.toISOString(), '2026-12-04T21:00:00.000Z')
  })

  it('reports no price without hiding the wrapper', () => {
    const r = readGap(quote({ issuer: 'ondo', priceUsd: null }), ref(), TUE_AFTER)
    assert.equal(r.state, 'no-price')
    assert.equal(r.gap, null)
    assert.deepEqual(classify(r), [])
  })
})

describe('issuer profiles', () => {
  it('@SC-002-05 shows redemption status and flags an Ondo gap while redemption is open', () => {
    const x = readGap(quote({ priceUsd: 416 }), ref(400, SAT), SAT)
    const o = readGap(quote({ issuer: 'ondo', mint: 'KeGv7', priceUsd: 416 }), ref(400, SAT), SAT)
    assert.equal(x.redemption, 'closed')
    assert.equal(o.redemption, 'open')
    assert.equal(classify(x)[0]?.unusual, false)
    assert.equal(classify(o)[0]?.unusual, true)
    assert.equal(ISSUERS.backpack.redemption('weekend'), 'closed')
  })

  it('@SC-002-06 treats Securitize outside extended hours as market closed', () => {
    const q = quote({ issuer: 'securitize', mint: 'HMgreF', priceUsd: null })
    const closed = readGap(q, ref(), TUE_OVERNIGHT)
    assert.equal(closed.state, 'market-closed')
    assert.deepEqual(classify(closed), [])
    assert.equal(readGap({ ...q, priceUsd: 400 }, ref(), TUE_REGULAR).state, 'ok')
  })
})

describe('classification', () => {
  it('raises risk past the threshold and buy-in at or below the fair-value band', () => {
    const risk = classify(readGap(quote({ priceUsd: 413 }), ref(), TUE_AFTER))
    assert.deepEqual(
      risk.map((s) => [s.kind, s.reason]),
      [['risk', 'gap']],
    )
    const buy = classify(readGap(quote({ priceUsd: 391 }), ref(), TUE_AFTER))
    assert.deepEqual(
      buy.map((s) => s.kind),
      ['buy-in'],
    )
    const both = classify(readGap(quote({ priceUsd: 386 }), ref(), TUE_AFTER))
    assert.deepEqual(
      both.map((s) => s.kind),
      ['risk', 'buy-in'],
    )
    const usdBand = classify(readGap(quote({ priceUsd: 395 }), ref(), TUE_AFTER), {
      riskPct: 3,
      band: { kind: 'usd', maxUsd: 396 },
      spikePct: 10,
    })
    assert.deepEqual(
      usdBand.map((s) => s.kind),
      ['buy-in'],
    )
  })

  it('@SC-002-07 treats a weekend spike as a risk likely to revert, never a bargain', () => {
    const fri = new Date('2026-12-04T21:00:00Z')
    const s = classify(readGap(quote({ priceUsd: 448 }), ref(400, fri), SAT))
    assert.deepEqual(
      s.map((x) => [x.kind, x.reason]),
      [['risk', 'spike-likely-to-revert']],
    )
  })

  it('raises risk for a paused wrapper', () => {
    const s = classify(readGap(quote({ paused: true }), ref(), TUE_AFTER))
    assert.deepEqual(
      s.map((x) => [x.kind, x.reason]),
      [['risk', 'paused']],
    )
  })
})

describe('alert de-duplication', () => {
  it('@SC-002-03 stops repeat alerts until the gap falls back under 2.5% and rises again', () => {
    const at = (min: number) => new Date(TUE_AFTER.getTime() + min * 60_000)
    const scan = (price: number, min: number, memory = {}) =>
      nextAlerts([readGap(quote({ priceUsd: price }), ref(400, at(min)), at(min))], memory, at(min))

    const a = scan(412.4, 0) // +3.1%
    assert.equal(a.alerts.length, 1)
    const b = scan(412, 5, a.memory) // +3.0%: still past, latched
    assert.equal(b.alerts.length, 0)
    const c = scan(410.8, 10, b.memory) // +2.7%: inside, but not by 0.5 points
    const d = scan(412.4, 15, c.memory)
    assert.equal(d.alerts.length, 0)
    const e = scan(409.6, 20, d.memory) // +2.4%: re-armed
    const f = scan(412.4, 90, e.memory) // past again, after the cooldown
    assert.equal(f.alerts.length, 1)
  })

  it('waits out the cooldown even when re-armed', () => {
    const at = (min: number) => new Date(TUE_AFTER.getTime() + min * 60_000)
    const scan = (price: number, min: number, memory = {}) =>
      nextAlerts([readGap(quote({ priceUsd: price }), ref(400, at(min)), at(min))], memory, at(min))
    const a = scan(412.4, 0)
    const b = scan(400, 5, a.memory)
    assert.equal(scan(412.4, 10, b.memory).alerts.length, 0)
  })
})
