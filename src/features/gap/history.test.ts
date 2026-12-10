import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { planNotifications } from './alert-plan.ts'
import { DEFAULT_THRESHOLDS } from './gap-engine.ts'
import {
  bandOf,
  historyLine,
  outcomesForOpen,
  regularOpenAt,
  summarise,
  type GapHistory,
  type GapOutcome,
  type ScanRow,
} from './history.ts'
import type { QuotesPayload } from './quotes.ts'

function payload(at: Date, share: number, token: number): QuotesPayload {
  return {
    generatedAt: at.toISOString(),
    attribution: 'Data provided by CoinGecko',
    origin: 'live',
    stocks: [
      {
        id: 'tesla',
        name: 'Tesla',
        ticker: 'TSLA',
        reference: { priceUsd: share, at: at.toISOString() },
        wrappers: [
          {
            issuer: 'xstocks',
            mint: 'XsDoVfq',
            symbol: 'TSLAx',
            priceUsd: token,
            sharesPerToken: 1,
            reserveUsd: 500_000,
          },
        ],
      },
    ],
  }
}
const scan = (iso: string, share: number, token: number): ScanRow => ({
  at: new Date(iso),
  payload: payload(new Date(iso), share, token),
})

function outcome(o: Partial<GapOutcome>): GapOutcome {
  return {
    mint: 'XsDoVfq',
    stockId: 'tesla',
    issuer: 'xstocks',
    symbol: 'TSLAx',
    session: 'weekend',
    peakAt: '2026-12-06T18:00:00Z',
    peakGapPct: 3,
    openDate: '2026-12-07',
    openGapPct: 0.4,
    closed: true,
    mover: 'token',
    ...o,
  }
}

describe('similar-gap history (UC-012)', () => {
  it('finds the 09:30 New York open in winter and skips non-trading days', () => {
    assert.equal(regularOpenAt('2026-12-14')?.toISOString(), '2026-12-14T14:30:00.000Z') // Monday, EST
    assert.equal(regularOpenAt('2026-07-06')?.toISOString(), '2026-07-06T13:30:00.000Z') // Monday, EDT
    assert.equal(regularOpenAt('2026-12-13'), null) // Sunday
    assert.equal(regularOpenAt('2026-12-25'), null) // Christmas
  })

  it('SC-012-03: records the gap 30 minutes after Monday open and which side moved', () => {
    const scans = [
      scan('2026-12-11T20:55:00Z', 400, 400.4), // Fri 15:55 ET, regular: not part of the closed period
      scan('2026-12-12T15:00:00Z', 400, 412), // Sat, +3%
      scan('2026-12-13T23:00:00Z', 400, 408), // Sun 18:00 ET, +2%
      scan('2026-12-14T15:00:00Z', 401, 402), // Mon 10:00 ET: share +0.25%, token back to +0.25%
    ]
    const [o, ...rest] = outcomesForOpen(scans, '2026-12-14')
    assert.equal(rest.length, 0)
    assert.equal(o.session, 'weekend')
    assert.equal(o.peakGapPct, 3)
    assert.equal(o.peakAt, '2026-12-12T15:00:00.000Z')
    assert.equal(o.openDate, '2026-12-14')
    assert.equal(o.openGapPct, 0.25)
    assert.equal(o.closed, true)
    assert.equal(o.mover, 'token')
  })

  it('records the share moving toward the token, and an open gap that stayed', () => {
    const scans = [scan('2026-12-12T15:00:00Z', 400, 412), scan('2026-12-14T15:05:00Z', 411, 412)]
    const [o] = outcomesForOpen(scans, '2026-12-14')
    assert.equal(o.mover, 'share')
    assert.equal(o.closed, true)
    const stayed = outcomesForOpen(
      [scan('2026-12-12T15:00:00Z', 400, 412), scan('2026-12-14T15:05:00Z', 400, 411)],
      '2026-12-14',
    )
    assert.equal(stayed[0].closed, false)
  })

  it('has no outcome without a scan near open + 30 minutes, or for a tiny gap', () => {
    assert.deepEqual(
      outcomesForOpen([scan('2026-12-12T15:00:00Z', 400, 412), scan('2026-12-14T15:20:00Z', 400, 401)], '2026-12-14'),
      [],
    )
    assert.deepEqual(
      outcomesForOpen([scan('2026-12-12T15:00:00Z', 400, 400.4), scan('2026-12-14T15:00:00Z', 400, 400)], '2026-12-14'),
      [],
    )
  })

  it('SC-012-01: states the count, closes and median at the open, with the start date', () => {
    const history: GapHistory = {
      since: '2026-12-06T00:05:00Z',
      outcomes: [
        ...[2.1, 2.5, 3, 3.2, 3.9, 2.2, 2.8].map((p, i) =>
          outcome({ peakGapPct: p, openGapPct: i * 0.2, closed: i < 6 }),
        ),
        outcome({ peakGapPct: -2.4, openGapPct: -1.5, closed: false }),
        outcome({ peakGapPct: 1.5 }), // other band
        outcome({ session: 'overnight' }), // other session
        outcome({ issuer: 'ondo' }), // other issuer
      ],
    }
    const s = summarise(history, { issuer: 'xstocks', session: 'weekend', gapPct: 3 })
    assert.equal(s.n, 8)
    assert.equal(s.closed, 6)
    assert.equal(s.medianOpenGapPct, 0.7) // |0, .2, .4, .6, .8, 1, 1.2, 1.5| -> (.6 + .8) / 2
    assert.equal(
      historyLine(s),
      "8 similar gaps since 6 Dec: 6 closed by the open, median gap at the open 0.70% (GapWatch's own record).",
    )
  })

  it('SC-012-02: too little history shows the count and no rate', () => {
    const history: GapHistory = { since: '2026-12-06T00:05:00Z', outcomes: [outcome({}), outcome({ peakGapPct: 2.5 })] }
    const s = summarise(history, { issuer: 'xstocks', session: 'weekend', gapPct: 3 })
    assert.equal(historyLine(s), 'Similar gaps: not enough history yet (2).')
    assert.doesNotMatch(historyLine(s), /closed|median|%/)
  })

  it('a regular-hours gap says the record covers closed-market gaps, not "(0)"', () => {
    const history: GapHistory = {
      since: '2026-12-06T00:05:00Z',
      outcomes: [2.1, 2.5, 3, 3.2, 3.9].map((p) => outcome({ peakGapPct: p, session: 'regular' as never })),
    }
    const s = summarise(history, { issuer: 'xstocks', session: 'regular', gapPct: 3.41 })
    assert.equal(s.n, 0)
    assert.equal(historyLine(s), 'Similar gaps: the record covers closed-market gaps only.')
    assert.doesNotMatch(historyLine(s), /not enough|\(0\)/)
  })

  it('SC-012-04: an alert carries past-tense history, never a prediction', () => {
    const at = new Date('2026-12-12T15:00:00Z') // Saturday
    const board = payload(at, 400, 413) // +3.25%
    board.history = {
      since: '2026-12-06T00:05:00Z',
      outcomes: [2.1, 2.5, 3, 3.2, 3.9].map((p) => outcome({ peakGapPct: p })),
    }
    const { notifications } = planNotifications(board, DEFAULT_THRESHOLDS, {}, {}, at)
    assert.equal(notifications.length, 1)
    const text = `${notifications[0].title} ${notifications[0].body}`
    assert.match(text, /5 similar gaps since 6 Dec: 5 closed by the open/)
    assert.match(text, /Data provided by CoinGecko/)
    assert.doesNotMatch(text, /\b(will|expect|likely to close|forecast|predict)/i)
  })

  it('alerts from a backend without history are unchanged', () => {
    const at = new Date('2026-12-12T15:00:00Z')
    const { notifications } = planNotifications(payload(at, 400, 413), DEFAULT_THRESHOLDS, {}, {}, at)
    assert.doesNotMatch(notifications[0].body, /similar/)
  })

  it('bands gaps by size, either sign', () => {
    assert.deepEqual([0.1, 0.3, -1.2, 3, -4.5].map(bandOf), [-1, 0, 1, 2, 3])
  })
})

describe('outcome job cost (Edge Function CPU limit)', () => {
  it('handles a weekend of 5-minute scans across 24 stocks in well under a second', () => {
    const scans: ScanRow[] = []
    for (let t = Date.parse('2026-12-11T20:50:00Z'); t <= Date.parse('2026-12-14T15:15:00Z'); t += 5 * 60_000) {
      const p = payload(new Date(t), 400, 400 * (1 + Math.sin(t / 1e7) * 0.02))
      p.stocks = Array.from({ length: 24 }, (_, i) => ({
        ...p.stocks[0],
        id: `s${i}`,
        wrappers: [0, 1, 2, 3].map((k) => ({ ...p.stocks[0].wrappers[0], mint: `m${i}_${k}` })),
      }))
      scans.push({ at: new Date(t), payload: p })
    }
    const started = performance.now()
    const out = outcomesForOpen(scans, '2026-12-14')
    assert.ok(out.length > 0)
    assert.ok(
      performance.now() - started < 1000,
      'outcomesForOpen must stay cheap: it runs inside one Edge Function call',
    )
  })
})
