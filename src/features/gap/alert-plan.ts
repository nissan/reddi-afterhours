/**
 * Turns a quotes board into the notifications to show (issue #7). Pure, so the app's background
 * task, the foreground refresh and the backend push sender all decide the same way.
 */
import { nextAlerts, readGap, type AlertMemory, type GapReading, type Session, type Thresholds } from './gap-engine.ts'
import { exposureLine, type HeldTokens } from './holdings.ts'
import { historyLine, parseHistory, summarise, type GapHistory } from './history.ts'
import { referenceOf, type QuotesPayload } from './quotes.ts'

export const SNOOZE_MS = 60 * 60 * 1000
/** Snooze key that pauses every stock (the Pause alerts shortcut). */
export const ALL_STOCKS = '*'

/** Stock id (or ALL_STOCKS) -> epoch ms until which that stock stays quiet. */
export type Snoozes = Record<string, number>

export type AlertChannel = 'risk' | 'buy-in'

export interface PlannedNotification {
  /** Stable per wrapper and kind, so a repeat replaces rather than stacks. */
  id: string
  channel: AlertChannel
  stockId: string
  /** The wrapper's mint, so tapping the alert can open Act or Reduce for it (issue #16). */
  mint: string
  /** The signed-in wallet holds this wrapper (issue #15). */
  held: boolean
  title: string
  body: string
}

export const SESSION_TEXT: Record<Session, string> = {
  regular: 'US market open',
  pre: 'pre-market',
  after: 'after hours',
  overnight: 'overnight',
  weekend: 'weekend',
  holiday: 'US holiday',
}

export const ISSUER_TEXT: Record<string, string> = {
  xstocks: 'xStocks',
  ondo: 'Ondo',
  backpack: 'Backpack',
  securitize: 'Securitize',
}

export function pct(gap: number): string {
  const p = gap * 100
  return `${p >= 0 ? '+' : ''}${p.toFixed(2)}%`
}

function describe(
  stockTicker: string,
  r: GapReading,
  channel: AlertChannel,
  reason?: string,
  unusual?: boolean,
  tokens?: number,
  history?: GapHistory,
) {
  const past = history
    ? ` ${historyLine(summarise(history, { issuer: r.quote.issuer, session: r.session, gapPct: (r.gap ?? 0) * 100 }))}`
    : ''
  const gap = pct(r.gap ?? 0)
  // Held wrappers state the dollar exposure; watched-only wrappers keep percentages.
  const exposure =
    tokens && tokens > 0 && r.quote.priceUsd !== null
      ? ` ${exposureLine(r.quote.symbol, tokens, r.quote.priceUsd, r.fairTokenUsd)}`
      : ''
  const who = `${r.quote.symbol} (${ISSUER_TEXT[r.quote.issuer] ?? r.quote.issuer})`
  const session = SESSION_TEXT[r.session]
  if (channel === 'buy-in') {
    return {
      title: `${stockTicker}: ${who} inside your fair-value band`,
      body: `${gap} vs the share, ${session}.${exposure}${past} Data provided by CoinGecko.`,
    }
  }
  const why =
    reason === 'paused'
      ? 'mint is paused'
      : reason === 'spike-likely-to-revert'
        ? 'spike with a flat share price, likely to revert'
        : unusual
          ? 'redemption is open, so this gap is unusual'
          : `${session} drift`
  return {
    title: `${stockTicker}: ${who} ${gap} gap`,
    body: `${why}.${exposure}${past} Data provided by CoinGecko.`,
  }
}

export function planNotifications(
  board: QuotesPayload,
  thresholds: Thresholds,
  memory: AlertMemory,
  snoozes: Snoozes,
  now: Date,
  held: HeldTokens = {},
  /** Only these stocks alert (UC-018). Omit to alert on every stock. */
  pinned?: readonly string[],
): { notifications: PlannedNotification[]; memory: AlertMemory } {
  // The bundled sample is labelled on screen; it must never page anyone.
  if (board.origin !== 'live') return { notifications: [], memory }
  const notifications: PlannedNotification[] = []
  const history = parseHistory(board.history)
  let mem = memory
  for (const stock of board.stocks) {
    const ref = referenceOf(stock)
    const readings = stock.wrappers.map((w) => readGap(w, ref, now))
    const res = nextAlerts(readings, mem, now, thresholds)
    mem = res.memory
    // Snoozed and unpinned stocks still update memory, so pinning or waking doesn't replay a stale alert.
    if (Math.max(snoozes[stock.id] ?? 0, snoozes[ALL_STOCKS] ?? 0) > now.getTime()) continue
    if (pinned && !pinned.includes(stock.id)) continue
    for (const a of res.alerts) {
      const channel: AlertChannel = a.signal.kind
      notifications.push({
        id: a.key,
        channel,
        stockId: stock.id,
        mint: a.reading.quote.mint,
        held: (held[a.reading.quote.mint] ?? 0) > 0,
        ...describe(
          stock.ticker,
          a.reading,
          channel,
          a.signal.reason,
          a.signal.unusual,
          held[a.reading.quote.mint],
          history,
        ),
      })
    }
  }
  return { notifications, memory: mem }
}

export function snooze(snoozes: Snoozes, stockId: string, now: Date): Snoozes {
  const live = Object.fromEntries(Object.entries(snoozes).filter(([, until]) => until > now.getTime()))
  return { ...live, [stockId]: now.getTime() + SNOOZE_MS }
}
