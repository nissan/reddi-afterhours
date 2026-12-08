import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { actGate, isWalletRejection, reviewQuote, USDC_MINT } from './act.ts'
import { DEFAULT_THRESHOLDS, readGap, type WrapperQuote } from './gap-engine.ts'
import { orderUrl, parseExecute, parseOrder, toBaseUnits, type JupiterOrder } from './jupiter.ts'

const TUE_AFTER = new Date('2026-12-08T22:30:00Z') // Tue 17:30 ET, xStocks quoted
const SAT = new Date('2026-12-12T15:00:00Z')
const MINT = 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB'
const REF = { priceUsd: 400, at: TUE_AFTER }

function wrapper(o: Partial<WrapperQuote> = {}): WrapperQuote {
  // $388 against a $400 share: 3% under, inside the default 2% band.
  return { issuer: 'xstocks', mint: MINT, symbol: 'TSLAx', priceUsd: 388, sharesPerToken: 1, reserveUsd: 50_000, ...o }
}

function order(o: Partial<JupiterOrder> = {}): JupiterOrder {
  // Pay 100 USDC, get 0.2577 TSLAx (8 decimals): ~$388.05 per token.
  return {
    inputMint: USDC_MINT,
    outputMint: MINT,
    inAmount: '100000000',
    outAmount: '25770000',
    otherAmountThreshold: '25640000',
    priceImpact: -0.12,
    feeBps: 10,
    slippageBps: 50,
    router: 'metis',
    transaction: 'AQAB',
    requestId: 'req-1',
    networkFeeLamports: 15_000,
    ...o,
  }
}

describe('act on an alert (UC-014)', () => {
  it('SC-014-01: a buy-in on a liquid wrapper may be acted on, and the quote shows price, impact, fees and the band', () => {
    const r = readGap(wrapper(), REF, TUE_AFTER)
    assert.deepEqual(actGate(r, DEFAULT_THRESHOLDS, 'buy'), { ok: true })
    const review = reviewQuote(order(), r, DEFAULT_THRESHOLDS, 'buy', 8)
    assert.equal(review.block, undefined)
    assert.equal(review.pay, 100)
    assert.equal(review.receive, 0.2577)
    assert.ok(Math.abs(review.pricePerTokenUsd - 388.05) < 0.01)
    assert.equal(review.ceilingUsd, 392) // 2% under the $400 share
    assert.ok(review.vsFair < -0.02)
    assert.equal(review.impactPct, 0.12)
    assert.equal(review.feeBps, 10)
    assert.equal(review.networkFeeSol, 0.000015)
  })

  it('SC-014-02: a wallet rejection is recognised, so nothing is sent', () => {
    assert.equal(isWalletRejection({ code: -3, message: 'transaction not signed' }), true)
    assert.equal(isWalletRejection({ code: -1, message: 'authorization request declined' }), true)
    assert.equal(isWalletRejection({ code: 'ERROR_ASSOCIATION_CANCELLED', message: 'x' }), true)
    assert.equal(isWalletRejection(new Error('User declined the request')), true)
    assert.equal(isWalletRejection(new Error('Network request failed')), false)
  })

  it('SC-014-03: Act is disabled on a thin pool', () => {
    const r = readGap(wrapper({ reserveUsd: 4_000 }), REF, TUE_AFTER)
    assert.deepEqual(actGate(r, DEFAULT_THRESHOLDS, 'buy'), { ok: false, reason: 'thin liquidity' })
  })

  it('SC-014-04: the price left the band since the alert', () => {
    // Board already above the band: no quote offered.
    const above = readGap(wrapper({ priceUsd: 399 }), REF, TUE_AFTER)
    assert.deepEqual(actGate(above, DEFAULT_THRESHOLDS, 'buy'), { ok: false, reason: 'price left your band' })
    // Board still inside, but the fresh quote is above the $392 ceiling: blocked before any signature.
    const inside = readGap(wrapper(), REF, TUE_AFTER)
    const review = reviewQuote(order({ outAmount: '25000000' }), inside, DEFAULT_THRESHOLDS, 'buy', 8) // $400/token
    assert.equal(review.block, 'price left your band since the alert')
  })

  it('closed markets, missing prices and paused mints disable Act', () => {
    const closed = readGap(wrapper({ issuer: 'securitize' }), REF, SAT)
    assert.deepEqual(actGate(closed, DEFAULT_THRESHOLDS, 'buy'), { ok: false, reason: 'market closed' })
    const noPrice = readGap(wrapper({ priceUsd: null }), REF, TUE_AFTER)
    assert.deepEqual(actGate(noPrice, DEFAULT_THRESHOLDS, 'buy'), { ok: false, reason: 'no CoinGecko price' })
    const paused = readGap(wrapper({ paused: true }), REF, TUE_AFTER)
    assert.deepEqual(actGate(paused, DEFAULT_THRESHOLDS, 'buy'), { ok: false, reason: 'issuer paused the mint' })
  })

  it('Reduce needs a holding and sells tokens for USDC', () => {
    const r = readGap(wrapper({ priceUsd: 416 }), REF, TUE_AFTER) // +4% risk
    assert.deepEqual(actGate(r, DEFAULT_THRESHOLDS, 'reduce', 0), { ok: false, reason: 'not held in this wallet' })
    assert.deepEqual(actGate(r, DEFAULT_THRESHOLDS, 'reduce', 2), { ok: true })
    const sell = order({
      inputMint: MINT,
      outputMint: USDC_MINT,
      inAmount: '100000000',
      outAmount: '415000000',
      otherAmountThreshold: '412000000',
    })
    const review = reviewQuote(sell, r, DEFAULT_THRESHOLDS, 'reduce', 8)
    assert.equal(review.block, undefined)
    assert.equal(review.pricePerTokenUsd, 415)
    assert.equal(review.ceilingUsd, null)
  })

  it('refuses quotes with high impact, wide slippage or the wrong token', () => {
    const r = readGap(wrapper(), REF, TUE_AFTER)
    assert.equal(
      reviewQuote(order({ priceImpact: -2.5 }), r, DEFAULT_THRESHOLDS, 'buy', 8).block,
      'price impact over 2%',
    )
    assert.equal(reviewQuote(order({ slippageBps: 500 }), r, DEFAULT_THRESHOLDS, 'buy', 8).block, 'slippage over 3%')
    assert.equal(
      reviewQuote(order({ outputMint: 'Other' }), r, DEFAULT_THRESHOLDS, 'buy', 8).block,
      'quote is for a different token',
    )
  })
})

describe('Jupiter v2 parsing', () => {
  it('builds an order URL with the taker only when known', () => {
    const base = 'https://api.jup.ag/swap/v2'
    assert.equal(
      orderUrl(base, { inputMint: 'A', outputMint: 'B', amount: 5n }),
      'https://api.jup.ag/swap/v2/order?inputMint=A&outputMint=B&amount=5',
    )
    assert.match(orderUrl(base, { inputMint: 'A', outputMint: 'B', amount: 5n, taker: 'Me' }), /&taker=Me$/)
  })

  it('parses an order and only counts network fees the taker pays', () => {
    const o = parseOrder({
      inputMint: 'A',
      outputMint: 'B',
      inAmount: '100',
      outAmount: '7',
      otherAmountThreshold: '6',
      priceImpact: -0.1,
      feeBps: 5,
      slippageBps: 30,
      router: 'jupiterz',
      transaction: 'AQ==',
      requestId: 'r',
      taker: 'Me',
      signatureFeeLamports: 5000,
      signatureFeePayer: 'Me',
      prioritizationFeeLamports: 9000,
      prioritizationFeePayer: 'Someone',
      rentFeeLamports: 2000,
    })
    assert.equal(o.networkFeeLamports, 7000)
    assert.equal(o.router, 'jupiterz')
  })

  it('throws on a quote with no route, and reads execute results', () => {
    assert.throws(() => parseOrder({ errorMessage: 'Insufficient funds', inAmount: '1', outAmount: '0' }), /No route/)
    assert.throws(() => parseOrder({ inAmount: '1', outAmount: '2' }), /request id/)
    assert.deepEqual(parseExecute({ status: 'Success', signature: 'sig' }), { ok: true, signature: 'sig' })
    assert.deepEqual(parseExecute({ status: 'Failed', code: -1, error: 'slippage' }), {
      ok: false,
      signature: undefined,
      error: 'slippage',
    })
  })

  it('converts typed amounts exactly or rejects them', () => {
    assert.equal(toBaseUnits('12.5', 6), 12_500_000n)
    assert.equal(toBaseUnits('0.000001', 6), 1n)
    assert.equal(toBaseUnits('0.0000001', 6), null)
    assert.equal(toBaseUnits('0', 6), null)
    assert.equal(toBaseUnits('-1', 6), null)
    assert.equal(toBaseUnits('1e3', 6), null)
  })
})
