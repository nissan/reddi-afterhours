/**
 * Act on an alert (issue #16, AH-014): when a swap may be offered, and whether a fresh quote still
 * honours the alert. Pure, so every refusal reason is tested and the screen only renders it.
 */
import { bandCeilingUsd, classify, type GapReading, type Thresholds } from './gap-engine.ts'
import { fromBaseUnits, type JupiterOrder } from './jupiter.ts'

export type ActSide = 'buy' | 'reduce'

/** Buys are paid in USDC; reductions are sold for USDC. */
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const USDC_DECIMALS = 6
/** Larger impact than this means the pool cannot take the trade without moving the price. */
export const MAX_IMPACT_PCT = 2
/** Jupiter picks slippage itself; refuse a quote that would tolerate more than this. */
export const MAX_SLIPPAGE_BPS = 300

export type ActCheck = { ok: true } | { ok: false; reason: string }

/** Whether Act (buy) or Reduce (sell) may be offered for this reading right now. */
export function actGate(r: GapReading, t: Thresholds, side: ActSide, heldTokens = 0): ActCheck {
  if (r.quote.paused) return { ok: false, reason: 'issuer paused the mint' }
  if (r.state === 'market-closed') return { ok: false, reason: 'market closed' }
  if (r.state === 'no-price') return { ok: false, reason: 'no CoinGecko price' }
  if (r.state === 'thin') return { ok: false, reason: 'thin liquidity' }
  if (r.state === 'suspect') return { ok: false, reason: 'CoinGecko price set aside as implausible' }
  if (side === 'reduce') return heldTokens > 0 ? { ok: true } : { ok: false, reason: 'not held in this wallet' }
  if (!classify(r, t).some((s) => s.kind === 'buy-in')) return { ok: false, reason: 'price left your band' }
  return { ok: true }
}

export interface QuoteReview {
  side: ActSide
  /** What you give: USDC for a buy, tokens for a reduce. */
  pay: number
  /** What you get: tokens for a buy, USDC for a reduce. */
  receive: number
  /** Least you get after slippage. */
  receiveAtLeast: number
  /** Effective USD per token in this quote. */
  pricePerTokenUsd: number
  /** The share price scaled to one token. */
  fairTokenUsd: number
  /** The user's band ceiling per token (buys only). */
  ceilingUsd: number | null
  /** Effective price against fair value, e.g. -0.024 for 2.4% under. */
  vsFair: number
  impactPct: number
  feeBps: number
  slippageBps: number
  networkFeeSol: number
  router: string
  /** Set when the quote must not be signed; the reason is shown instead of the sign button. */
  block?: string
}

/** Read a fresh quote against the band and safety limits. A blocked review never reaches the wallet. */
export function reviewQuote(
  order: JupiterOrder,
  r: GapReading,
  t: Thresholds,
  side: ActSide,
  tokenDecimals: number,
): QuoteReview {
  const inDecimals = side === 'buy' ? USDC_DECIMALS : tokenDecimals
  const outDecimals = side === 'buy' ? tokenDecimals : USDC_DECIMALS
  const pay = fromBaseUnits(order.inAmount, inDecimals)
  const receive = fromBaseUnits(order.outAmount, outDecimals)
  const receiveAtLeast = fromBaseUnits(order.otherAmountThreshold, outDecimals)
  const pricePerTokenUsd = side === 'buy' ? pay / receive : receive / pay
  const ceilingUsd = side === 'buy' ? bandCeilingUsd(t.band, r.fairTokenUsd) : null
  const impactPct = Math.abs(order.priceImpact)
  const review: QuoteReview = {
    side,
    pay,
    receive,
    receiveAtLeast,
    pricePerTokenUsd,
    fairTokenUsd: r.fairTokenUsd,
    ceilingUsd,
    vsFair: pricePerTokenUsd / r.fairTokenUsd - 1,
    impactPct,
    feeBps: order.feeBps,
    slippageBps: order.slippageBps,
    networkFeeSol: order.networkFeeLamports / 1e9,
    router: order.router,
  }
  const expected = side === 'buy' ? [USDC_MINT, r.quote.mint] : [r.quote.mint, USDC_MINT]
  if (order.inputMint !== expected[0] || order.outputMint !== expected[1]) {
    return { ...review, block: 'quote is for a different token' }
  }
  if (ceilingUsd !== null && pricePerTokenUsd > ceilingUsd) {
    return { ...review, block: 'price left your band since the alert' }
  }
  if (impactPct > MAX_IMPACT_PCT) return { ...review, block: `price impact over ${MAX_IMPACT_PCT}%` }
  if (order.slippageBps > MAX_SLIPPAGE_BPS) return { ...review, block: `slippage over ${MAX_SLIPPAGE_BPS / 100}%` }
  return review
}

/** Wallet errors that mean the user said no, as opposed to a failure worth retrying. */
export function isWalletRejection(e: unknown): boolean {
  const err = e as { code?: unknown; message?: unknown; name?: unknown } | null
  const code = err?.code
  // MWA protocol: -1 authorization failed (declined), -3 not signed (declined).
  // Session-level: the user backed out of the wallet before it answered.
  if (code === -1 || code === -3) return true
  if (code === 'ERROR_ASSOCIATION_CANCELLED' || code === 'ERROR_SESSION_CLOSED') return true
  const msg = typeof err?.message === 'string' ? err.message.toLowerCase() : ''
  return /declin|reject|cancel|not signed|user denied/.test(msg)
}
