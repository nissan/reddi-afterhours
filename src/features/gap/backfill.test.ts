import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { backfillCells, weekendOutcomes, weekendWindows, type BackfillOutcome, type Candle } from './backfill.ts'
import { historyLine, parseHistory, summarise, type GapHistory } from './history.ts'

const W = { mint: 'XsDoVfq', stockId: 'tesla', issuer: 'xstocks' as const, symbol: 'TSLAx' }
const s = (iso: string) => Date.parse(iso) / 1000

/** Hourly candles from Fri 4 Dec 2026 19:00 UTC to Mon 7 Dec 16:00 UTC, flat at `base` unless overridden. */
function weekend(base: number, prices: Record<string, number>): Candle[] {
  const out: Candle[] = []
  for (let t = s('2026-12-04T19:00:00Z'); t <= s('2026-12-07T16:00:00Z'); t += 3600) {
    const iso = new Date(t * 1000).toISOString().replace('.000', '')
    const p = prices[iso] ?? base
    out.push([t, p, p, p, p, 1000])
  }
  return out
}

describe('weekend backfill from CoinGecko token history (#83)', () => {
  it('finds opens that follow a weekend, with the close before them', () => {
    const w = weekendWindows('2026-11-23', '2026-12-08')
    assert.deepEqual(
      w.map((x) => [x.openDate, x.lastClose.toISOString(), x.openAt.toISOString()]),
      [
        ['2026-11-23', '2026-11-20T21:00:00.000Z', '2026-11-23T14:30:00.000Z'],
        // The engine's calendar has no half days, so Fri 27 Nov (after Thanksgiving) closes at 16:00.
        ['2026-11-30', '2026-11-27T21:00:00.000Z', '2026-11-30T14:30:00.000Z'],
        ['2026-12-07', '2026-12-04T21:00:00.000Z', '2026-12-07T14:30:00.000Z'],
      ],
    )
  })

  it('reads the weekend peak against Friday close and where Monday 10:00 landed', () => {
    const windows = weekendWindows('2026-12-07', '2026-12-07')
    // Friday close $400 (hour 20:00-21:00 UTC). Weekend peak $412 on Sunday. Monday 10:00 ET $410.
    const candles = weekend(400, { '2026-12-06T18:00:00Z': 412, '2026-12-07T15:00:00Z': 410 })
    const [o] = weekendOutcomes(candles, W, windows)
    assert.equal(o.source, 'coingecko-token-history')
    assert.equal(o.openDate, '2026-12-07')
    assert.equal(o.peakGapPct, 3)
    assert.equal(o.peakAt, '2026-12-06T19:00:00.000Z')
    assert.equal(o.mondayMovePct, 2.5)
    assert.equal(o.mover, 'share') // Monday sat nearer the peak: the share caught up
  })

  it('says the token gave back when Monday returned to Friday close', () => {
    const windows = weekendWindows('2026-12-07', '2026-12-07')
    const candles = weekend(400, { '2026-12-05T12:00:00Z': 388, '2026-12-07T15:00:00Z': 399 })
    const [o] = weekendOutcomes(candles, W, windows)
    assert.equal(o.peakGapPct, -3)
    assert.equal(o.mover, 'token')
  })

  it('ignores moves outside the weekend session (after hours, overnight, pre-market)', () => {
    const windows = weekendWindows('2026-12-07', '2026-12-07')
    // Friday 21:00 UTC is after hours; Monday 12:00 UTC is pre-market. Only a small weekend move.
    const candles = weekend(400, {
      '2026-12-04T21:00:00Z': 440,
      '2026-12-07T12:00:00Z': 430,
      '2026-12-06T10:00:00Z': 402,
    })
    const [o] = weekendOutcomes(candles, W, windows)
    assert.equal(o.peakGapPct, 0.5)
  })

  it('skips weekends with a missing anchor, a tiny gap or an implausible one', () => {
    const windows = weekendWindows('2026-12-07', '2026-12-07')
    const noFriday = weekend(400, { '2026-12-06T18:00:00Z': 412 }).filter((c) => c[0] !== s('2026-12-04T20:00:00Z'))
    assert.deepEqual(weekendOutcomes(noFriday, W, windows), [])
    const noMonday = weekend(400, { '2026-12-06T18:00:00Z': 412 }).filter(
      (c) => c[0] !== s('2026-12-07T15:00:00Z') && c[0] !== s('2026-12-07T14:00:00Z'),
    )
    assert.deepEqual(weekendOutcomes(noMonday, W, windows), [])
    assert.deepEqual(weekendOutcomes(weekend(400, { '2026-12-06T18:00:00Z': 400.4 }), W, windows), [])
    assert.deepEqual(weekendOutcomes(weekend(400, { '2026-12-06T18:00:00Z': 600 }), W, windows), [])
    assert.deepEqual(weekendOutcomes([[NaN, 1, 1, 1, 1, 1] as Candle], W, windows), [])
  })

  it('counts outcomes per issuer and band', () => {
    const o = (issuer: BackfillOutcome['issuer'], peakGapPct: number, mover: 'token' | 'share') => ({
      issuer,
      peakGapPct,
      mover,
    })
    assert.deepEqual(
      backfillCells([
        o('xstocks', 2.5, 'share'),
        o('xstocks', -3.1, 'token'),
        o('xstocks', 0.5, 'token'),
        o('backpack', 2.2, 'share'),
        o('xstocks', 0.1, 'share'),
      ]),
      [
        { issuer: 'backpack', band: 2, n: 1, shareCaughtUp: 1, tokenGaveBack: 0 },
        { issuer: 'xstocks', band: 0, n: 1, shareCaughtUp: 0, tokenGaveBack: 1 },
        { issuer: 'xstocks', band: 2, n: 2, shareCaughtUp: 1, tokenGaveBack: 1 },
      ],
    )
  })
})

describe('similar-gap line with a backfilled weekend record (#83)', () => {
  const history: GapHistory = {
    since: '2026-12-06T00:05:00Z',
    outcomes: [],
    weekendBackfill: {
      source: 'coingecko-token-history',
      from: '2026-09-14',
      to: '2026-11-30',
      cells: [{ issuer: 'xstocks', band: 2, n: 7, shareCaughtUp: 4, tokenGaveBack: 3 }],
    },
  }

  it('uses the backfill for a weekend gap when our own record is thin, labelled and past tense', () => {
    const line = historyLine(summarise(history, { issuer: 'xstocks', session: 'weekend', gapPct: 2.6 }))
    assert.equal(
      line,
      "7 similar weekend gaps since 14 Sep 2026: by Monday's open the share had caught up in 4 and the token had given back in 3 (CoinGecko token history).",
    )
    assert.doesNotMatch(line, /\b(will|expect|likely|forecast|predict)/i)
  })

  it('never uses it for other sessions, other bands or thin cells', () => {
    assert.match(
      historyLine(summarise(history, { issuer: 'xstocks', session: 'overnight', gapPct: 2.6 })),
      /not enough/,
    )
    assert.match(historyLine(summarise(history, { issuer: 'xstocks', session: 'weekend', gapPct: 1.2 })), /not enough/)
    const thin = structuredClone(history)
    thin.weekendBackfill!.cells[0].n = 4
    thin.weekendBackfill!.cells[0].shareCaughtUp = 1
    assert.match(historyLine(summarise(thin, { issuer: 'xstocks', session: 'weekend', gapPct: 2.6 })), /not enough/)
  })

  it('prefers our own record once it has enough matches', () => {
    const own = structuredClone(history)
    own.outcomes = [2.1, 2.5, 3, 3.2, 3.9].map((p) => ({
      mint: 'm',
      stockId: 'tesla',
      issuer: 'xstocks' as const,
      symbol: 'TSLAx',
      session: 'weekend' as const,
      peakAt: '2026-12-06T18:00:00Z',
      peakGapPct: p,
      openDate: '2026-12-07',
      openGapPct: 0.2,
      closed: true,
      mover: 'token' as const,
    }))
    assert.match(
      historyLine(summarise(own, { issuer: 'xstocks', session: 'weekend', gapPct: 2.6 })),
      /GapWatch's own record/,
    )
  })

  it('drops a malformed backfill and keeps the rest of the history', () => {
    const bad = parseHistory({ ...history, weekendBackfill: { source: 'other', from: 'x', to: 'y', cells: [] } })
    assert.equal(bad?.weekendBackfill, undefined)
    const mixed = parseHistory({
      ...history,
      weekendBackfill: {
        ...history.weekendBackfill,
        cells: [
          ...history.weekendBackfill!.cells,
          { issuer: 'xstocks', band: 1, n: 5, shareCaughtUp: 9, tokenGaveBack: 0 },
        ],
      },
    })
    assert.equal(mixed?.weekendBackfill?.cells.length, 1)
    assert.equal(parseHistory(history)?.weekendBackfill?.cells[0].n, 7)
  })
})
