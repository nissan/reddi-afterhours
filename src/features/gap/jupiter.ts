/**
 * Jupiter Swap API v2 client pieces (issue #16, AH-014). Pure parsing and URL building; the fetches
 * live in the Act hook. No API key: the keyless tier is enough for one person tapping Act, and a key
 * must never ship in the APK. EXPO_PUBLIC_JUPITER_API_URL can point at a key-holding proxy later.
 *
 * Docs read 8 Dec 2026: https://developers.jup.ag/docs/swap/order-and-execute and
 * https://developers.jup.ag/docs/api-reference/swap/order
 */

export const JUPITER_SWAP_URL = 'https://api.jup.ag/swap/v2'

export interface JupiterOrder {
  inputMint: string
  outputMint: string
  /** Raw base units. */
  inAmount: string
  outAmount: string
  /** Minimum output after slippage, raw base units. */
  otherAmountThreshold: string
  /** Percentage points; negative means the trade moves the price against you. */
  priceImpact: number
  /** Total fee rate, including Jupiter's platform fee. */
  feeBps: number
  slippageBps: number
  router: string
  /** Base64 unsigned transaction; null without a taker, "" when it could not be built. */
  transaction: string | null
  requestId: string
  /** Lamports the taker pays for signature, priority and rent, when the taker pays them. */
  networkFeeLamports: number
  errorMessage?: string
}

export function orderUrl(
  base: string,
  p: { inputMint: string; outputMint: string; amount: bigint; taker?: string },
): string {
  const q = new URLSearchParams({ inputMint: p.inputMint, outputMint: p.outputMint, amount: p.amount.toString() })
  if (p.taker) q.set('taker', p.taker)
  return `${base}/order?${q.toString()}`
}

const isUint = (v: unknown): v is string => typeof v === 'string' && /^\d+$/.test(v)
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

/** Validate an /order response. Anything that would make the review screen lie throws instead. */
export function parseOrder(value: unknown): JupiterOrder {
  const v = (value ?? {}) as Record<string, unknown>
  const err = typeof v.errorMessage === 'string' ? v.errorMessage : typeof v.error === 'string' ? v.error : undefined
  if (!isUint(v.inAmount) || !isUint(v.outAmount) || v.outAmount === '0') {
    throw new Error(err ? `No route: ${err}` : 'Jupiter returned no route for this amount')
  }
  if (typeof v.requestId !== 'string' || !v.requestId) throw new Error('Jupiter quote has no request id')
  if (typeof v.inputMint !== 'string' || typeof v.outputMint !== 'string') throw new Error('Jupiter quote has no mints')
  const taker = typeof v.taker === 'string' ? v.taker : undefined
  const paidByTaker = (payer: unknown) => payer === undefined || payer === null || payer === taker
  const networkFeeLamports =
    (paidByTaker(v.signatureFeePayer) ? num(v.signatureFeeLamports) : 0) +
    (paidByTaker(v.prioritizationFeePayer) ? num(v.prioritizationFeeLamports) : 0) +
    (paidByTaker(v.rentFeePayer) ? num(v.rentFeeLamports) : 0)
  return {
    inputMint: v.inputMint,
    outputMint: v.outputMint,
    inAmount: v.inAmount,
    outAmount: v.outAmount,
    otherAmountThreshold: isUint(v.otherAmountThreshold) ? v.otherAmountThreshold : v.outAmount,
    priceImpact: num(v.priceImpact),
    feeBps: num(v.feeBps),
    slippageBps: num(v.slippageBps),
    router: typeof v.router === 'string' ? v.router : 'unknown',
    transaction: typeof v.transaction === 'string' ? v.transaction : null,
    requestId: v.requestId,
    networkFeeLamports,
    errorMessage: err,
  }
}

export interface ExecuteResult {
  ok: boolean
  signature?: string
  error?: string
}

export function parseExecute(value: unknown): ExecuteResult {
  const v = (value ?? {}) as Record<string, unknown>
  const signature = typeof v.signature === 'string' && v.signature ? v.signature : undefined
  if (v.status === 'Success' && signature) return { ok: true, signature }
  const error =
    typeof v.error === 'string' ? v.error : `Swap failed${v.code !== undefined ? ` (code ${String(v.code)})` : ''}`
  return { ok: false, signature, error }
}

/** "12.5" with 6 decimals -> 12500000n. No floats: a typed amount is exact or rejected. */
export function toBaseUnits(text: string, decimals: number): bigint | null {
  const t = text.trim()
  const m = /^(\d+)(?:\.(\d*))?$/.exec(t)
  if (!m) return null
  const frac = m[2] ?? ''
  if (frac.length > decimals) return null
  const units = BigInt(m[1] + frac.padEnd(decimals, '0'))
  return units > 0n ? units : null
}

export function fromBaseUnits(raw: string | bigint, decimals: number): number {
  return Number(raw) / 10 ** decimals
}
