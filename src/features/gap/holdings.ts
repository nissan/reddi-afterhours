/**
 * What the signed-in wallet holds (issue #15, AH-013). Pure, so the board, the alert planner and
 * the tests read holdings the same way.
 *
 * Amounts come from the raw token amount and the mint's decimals, never from the RPC's `uiAmount`:
 * for a Token-2022 mint with the scaled UI amount extension the RPC already multiplies `uiAmount`,
 * while the board's prices and `sharesPerToken` are per unscaled token.
 */
import type { WrapperQuote } from './gap-engine.ts'
import { referenceOf, type QuotesPayload } from './quotes.ts'

export const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
// One source for the Token-2022 id: the Genesis check already uses (and proves) it.
export { TOKEN_2022_PROGRAM } from './genesis.ts'

export interface TokenBalance {
  mint: string
  /** Raw amount in base units, as the RPC returns it. */
  amount: string
  decimals: number
}

export interface Holding {
  stockId: string
  ticker: string
  quote: WrapperQuote
  /** Unscaled tokens held. */
  tokens: number
  /** Shares those tokens stand for, after the scaled UI multiplier or rebase. */
  shares: number
  /** Tokens at the wrapper's CoinGecko price, or null when CoinGecko has no price. */
  valueAtTokenUsd: number | null
  /** Shares at the real share price. */
  valueAtShareUsd: number
  /** valueAtToken - valueAtShare: positive means the holding is priced over the share. */
  diffUsd: number | null
}

/** Mint -> unscaled tokens held. Small enough to cache for the background alert task. */
export type HeldTokens = Record<string, number>

/** Read `getTokenAccountsByOwner` (jsonParsed) results; anything malformed is skipped, not guessed. */
export function parseTokenAccounts(value: unknown): TokenBalance[] {
  if (!Array.isArray(value)) return []
  const out: TokenBalance[] = []
  for (const item of value) {
    const info = (item as { account?: { data?: { parsed?: { info?: unknown } } } })?.account?.data?.parsed?.info as
      { mint?: unknown; tokenAmount?: { amount?: unknown; decimals?: unknown } } | undefined
    const mint = info?.mint
    const amount = info?.tokenAmount?.amount
    const decimals = info?.tokenAmount?.decimals
    if (typeof mint !== 'string' || typeof amount !== 'string' || !/^\d+$/.test(amount)) continue
    if (typeof decimals !== 'number' || !Number.isInteger(decimals) || decimals < 0 || decimals > 18) continue
    if (amount === '0') continue
    out.push({ mint, amount, decimals })
  }
  return out
}

export function toTokens(amount: string, decimals: number): number {
  return Number(amount) / 10 ** decimals
}

/** Sum balances per mint (a wallet can hold several accounts for one mint). */
export function heldTokens(balances: TokenBalance[]): HeldTokens {
  const out: HeldTokens = {}
  for (const b of balances) out[b.mint] = (out[b.mint] ?? 0) + toTokens(b.amount, b.decimals)
  return out
}

/** Match held mints against the wrappers on the board, largest holding first. */
export function matchHoldings(held: HeldTokens, board: QuotesPayload): Holding[] {
  const out: Holding[] = []
  for (const stock of board.stocks) {
    const ref = referenceOf(stock)
    for (const quote of stock.wrappers) {
      const tokens = held[quote.mint]
      if (!(tokens > 0)) continue
      const shares = tokens * quote.sharesPerToken
      const valueAtShareUsd = shares * ref.priceUsd
      const valueAtTokenUsd = quote.priceUsd === null ? null : tokens * quote.priceUsd
      out.push({
        stockId: stock.id,
        ticker: stock.ticker,
        quote,
        tokens,
        shares,
        valueAtTokenUsd,
        valueAtShareUsd,
        diffUsd: valueAtTokenUsd === null ? null : valueAtTokenUsd - valueAtShareUsd,
      })
    }
  }
  return out.sort((a, b) => (b.valueAtTokenUsd ?? b.valueAtShareUsd) - (a.valueAtTokenUsd ?? a.valueAtShareUsd))
}

function money(v: number): string {
  return `$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
}

export function fmtTokens(v: number): string {
  return v.toLocaleString('en-US', { maximumFractionDigits: v < 1 ? 6 : 4 })
}

/**
 * The dollar line an alert on a held wrapper carries, e.g. "Your 2 TSLAx are $8.20 over the share
 * value." `tokenPriceUsd` and `fairTokenUsd` come from the same reading that fired the alert.
 */
export function exposureLine(symbol: string, tokens: number, tokenPriceUsd: number, fairTokenUsd: number): string {
  const diff = tokens * (tokenPriceUsd - fairTokenUsd)
  const side = diff >= 0 ? 'over' : 'under'
  return `Your ${fmtTokens(tokens)} ${symbol}: ${money(diff)} ${side} the share value.`
}
