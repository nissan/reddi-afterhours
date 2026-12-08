/**
 * The on-demand test alert (issue #46, UC-017). Pure, so the label and content rules are tested
 * without a device. It reads the board only: it never sees alert memory, snoozes or thresholds,
 * so sending one cannot change what a real alert does next.
 */
import { ISSUER_TEXT, pct, SESSION_TEXT, type PlannedNotification } from './alert-plan.ts'
import { readGap, type GapReading } from './gap-engine.ts'
import { historyLine, parseHistory, summarise } from './history.ts'
import { referenceOf, type QuotesPayload } from './quotes.ts'

/** Stable, so a second tap replaces the first test alert instead of stacking. */
export const TEST_ALERT_ID = 'gapwatch-test-alert'

export interface TestAlert extends PlannedNotification {
  /** Marks the notification so its Snooze action does nothing. */
  test: true
}

/** The widest gap the engine trusts on this board (liquid, priced, market quoted), if any. */
export function widestReading(
  board: QuotesPayload,
  now: Date,
): { ticker: string; stockId: string; r: GapReading } | null {
  let best: { ticker: string; stockId: string; r: GapReading } | null = null
  for (const stock of board.stocks) {
    const ref = referenceOf(stock)
    for (const w of stock.wrappers) {
      const r = readGap(w, ref, now)
      if (r.state !== 'ok' || r.gap === null) continue
      if (!best || Math.abs(r.gap) > Math.abs(best.r.gap ?? 0)) best = { ticker: stock.ticker, stockId: stock.id, r }
    }
  }
  return best
}

export function planTestAlert(board: QuotesPayload, now: Date): TestAlert {
  const sample = board.origin !== 'live'
  // The bundled sample is read as of its capture time, as the board does, so its session is true.
  const at = sample ? new Date(board.generatedAt) : now
  const label = sample ? 'Test alert · Sample data' : 'Test alert'
  const w = widestReading(board, at)
  if (!w) {
    return {
      id: TEST_ALERT_ID,
      channel: 'risk',
      stockId: board.stocks[0]?.id ?? '',
      mint: '',
      held: false,
      test: true,
      title: `${label}: no priced wrapper right now`,
      body: 'Real alerts and your bands are unchanged. Data provided by CoinGecko.',
    }
  }
  const { r } = w
  const history = parseHistory(board.history)
  const past = history
    ? ` ${historyLine(summarise(history, { issuer: r.quote.issuer, session: r.session, gapPct: (r.gap ?? 0) * 100 }))}`
    : ''
  return {
    id: TEST_ALERT_ID,
    channel: 'risk',
    stockId: w.stockId,
    mint: r.quote.mint,
    // Never offers Act or Reduce: a test alert keeps the plain Open / Snooze / Adjust actions.
    held: false,
    test: true,
    title: `${label} · ${w.ticker}: ${r.quote.symbol} (${ISSUER_TEXT[r.quote.issuer] ?? r.quote.issuer}) ${pct(r.gap ?? 0)} gap`,
    body: `Widest gap on the board now, ${SESSION_TEXT[r.session]}.${past} Real alerts and your bands are unchanged. Data provided by CoinGecko.`,
  }
}
