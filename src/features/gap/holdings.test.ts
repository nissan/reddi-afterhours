import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { planNotifications } from './alert-plan.ts'
import { DEFAULT_THRESHOLDS } from './gap-engine.ts'
import { isAddress } from '@solana/kit'
import { USDC_MINT } from './act.ts'
import {
  exposureLine,
  heldTokens,
  matchHoldings,
  parseTokenAccounts,
  TOKEN_2022_PROGRAM,
  TOKEN_PROGRAM,
} from './holdings.ts'
import type { QuotesPayload } from './quotes.ts'

const TUE_AFTER = new Date('2026-12-08T22:30:00Z') // Tue 17:30 ET

const TSLAX = 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB'
const NVDAX = 'NvdaxTestMint11111111111111111111111111111'
const ONDO = 'KeGv7bsfR4MheC1CkmnAVceoApjrkvBhHYjWb67ondo'

function board(o: { tslaPrice?: number; tslaShares?: number } = {}): QuotesPayload {
  return {
    generatedAt: TUE_AFTER.toISOString(),
    attribution: 'Data provided by CoinGecko',
    origin: 'live',
    stocks: [
      {
        id: 'tesla',
        name: 'Tesla',
        ticker: 'TSLA',
        reference: { priceUsd: 400, at: TUE_AFTER.toISOString() },
        wrappers: [
          {
            issuer: 'xstocks',
            mint: TSLAX,
            symbol: 'TSLAx',
            priceUsd: o.tslaPrice ?? 412,
            sharesPerToken: o.tslaShares ?? 1,
            reserveUsd: 1_800_000,
          },
          { issuer: 'ondo', mint: ONDO, symbol: 'TSLAon', priceUsd: null, sharesPerToken: 1, reserveUsd: 2_000 },
        ],
      },
      {
        id: 'nvidia',
        name: 'NVIDIA',
        ticker: 'NVDA',
        reference: { priceUsd: 180, at: TUE_AFTER.toISOString() },
        wrappers: [
          { issuer: 'xstocks', mint: NVDAX, symbol: 'NVDAx', priceUsd: 179, sharesPerToken: 1, reserveUsd: 900_000 },
        ],
      },
    ],
  }
}

/** One jsonParsed token account as getTokenAccountsByOwner returns it. */
function account(mint: string, amount: string, decimals: number, uiAmount?: number) {
  return {
    pubkey: 'acct',
    account: {
      data: {
        parsed: {
          info: { mint, owner: 'me', tokenAmount: { amount, decimals, uiAmount: uiAmount ?? null } },
          type: 'account',
        },
        program: 'spl-token-2022',
      },
    },
  }
}

describe('wallet holdings (UC-013)', () => {
  it('reads real program ids and mints (a malformed id made every wallet read fail on 8 Dec)', () => {
    for (const id of [TOKEN_PROGRAM, TOKEN_2022_PROGRAM, USDC_MINT, TSLAX]) assert.equal(isAddress(id), true, id)
    assert.equal(TOKEN_2022_PROGRAM, 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb')
  })

  it('SC-013-01: held wrappers are matched with shares, value at token price and at share price', () => {
    const balances = parseTokenAccounts([account(TSLAX, '200000000', 8), account(NVDAX, '1000000000', 8)])
    const rows = matchHoldings(heldTokens(balances), board())
    assert.deepEqual(
      rows.map((r) => [r.quote.symbol, r.tokens, r.shares]),
      [
        ['NVDAx', 10, 10],
        ['TSLAx', 2, 2],
      ],
    )
    const tsla = rows.find((r) => r.quote.symbol === 'TSLAx')!
    assert.equal(tsla.valueAtTokenUsd, 824)
    assert.equal(tsla.valueAtShareUsd, 800)
    assert.equal(tsla.diffUsd, 24)
  })

  it('SC-013-02: the scaled UI multiplier is applied to shares and dollar values, not taken from uiAmount', () => {
    // The RPC's uiAmount (4) is already scaled; the raw amount (2 tokens) times sharesPerToken (2) gives 4 shares.
    const balances = parseTokenAccounts([account(TSLAX, '200000000', 8, 4)])
    const [tsla] = matchHoldings(heldTokens(balances), board({ tslaShares: 2, tslaPrice: 824 }))
    assert.equal(tsla.tokens, 2)
    assert.equal(tsla.shares, 4)
    assert.equal(tsla.valueAtShareUsd, 1600)
    assert.equal(tsla.valueAtTokenUsd, 1648)
    assert.equal(tsla.diffUsd, 48)
  })

  it('SC-013-03: an empty wallet, zero balances and unsupported mints hold nothing', () => {
    assert.deepEqual(matchHoldings(heldTokens(parseTokenAccounts([])), board()), [])
    const balances = parseTokenAccounts([account(TSLAX, '0', 8), account('SomeOtherMint111', '5000', 2)])
    assert.deepEqual(matchHoldings(heldTokens(balances), board()), [])
  })

  it('a wrapper with no CoinGecko price shows share value but no token value', () => {
    const [ondo] = matchHoldings({ [ONDO]: 3 }, board())
    assert.equal(ondo.valueAtShareUsd, 1200)
    assert.equal(ondo.valueAtTokenUsd, null)
    assert.equal(ondo.diffUsd, null)
  })

  it('sums several accounts of one mint and skips malformed accounts', () => {
    const balances = parseTokenAccounts([
      account(TSLAX, '100000000', 8),
      account(TSLAX, '50000000', 8),
      { account: { data: { parsed: { info: { mint: TSLAX, tokenAmount: { amount: '-1', decimals: 8 } } } } } },
      { account: { data: 'base64' } },
      null,
    ])
    assert.deepEqual(heldTokens(balances), { [TSLAX]: 1.5 })
  })

  it('SC-013-04: a risk alert on a held wrapper states the dollar difference for the holding', () => {
    // 2 TSLAx at $412 against a $400 share: +3%, past the 3% risk threshold.
    const { notifications } = planNotifications(board(), DEFAULT_THRESHOLDS, {}, {}, TUE_AFTER, { [TSLAX]: 2 })
    const risk = notifications.find((n) => n.channel === 'risk')!
    assert.equal(risk.held, true)
    assert.equal(risk.mint, TSLAX)
    assert.match(risk.body, /Your 2 TSLAx: \$24\.00 over the share value\./)
    assert.match(risk.body, /Data provided by CoinGecko\.$/)
  })

  it('an alert on a watched-only wrapper keeps percentages and no dollar line', () => {
    const { notifications } = planNotifications(board(), DEFAULT_THRESHOLDS, {}, {}, TUE_AFTER)
    const risk = notifications.find((n) => n.channel === 'risk')!
    assert.equal(risk.held, false)
    assert.doesNotMatch(risk.body, /Your /)
    assert.doesNotMatch(risk.body, /\$/)
  })

  it('states exposure under the share value too', () => {
    assert.equal(exposureLine('NVDAx', 10, 179, 180), 'Your 10 NVDAx: $10.00 under the share value.')
  })
})
