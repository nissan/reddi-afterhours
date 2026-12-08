import {
  address,
  getAddressDecoder,
  getBase64Decoder,
  getBase64Encoder,
  getTransactionDecoder,
  getTransactionEncoder,
} from '@solana/kit'
import { useMutation, useQuery } from '@tanstack/react-query'
import { transact, useMobileWallet } from '@wallet-ui/react-native-kit'

import type { ActSide, QuoteReview } from '@/features/gap/act'
import { USDC_DECIMALS, USDC_MINT } from '@/features/gap/act'
import { gapStorage } from '@/features/gap/data-access/gap-storage'
import { waitForActive } from '@/features/gap/data-access/use-save-watchlist'
import { JUPITER_SWAP_URL, orderUrl, parseExecute, parseOrder, type JupiterOrder } from '@/features/gap/jupiter'
import { mainnetRpc } from '@/features/wallet/data-access/mainnet-rpc'

export const JUPITER_API_URL = process.env.EXPO_PUBLIC_JUPITER_API_URL || JUPITER_SWAP_URL
/** Wrappers trade on mainnet only, whichever cluster the rest of the app is set to. */
const MAINNET = 'solana:mainnet'
const MAINNET_AUTH_KEY = 'act:mainnet-auth:v1'
const ACT_LOG_KEY = 'act:log:v1'

/** Decimals of the wrapper mint, read once from mainnet. */
export function useMintDecimals(mint: string | undefined) {
  return useQuery({
    enabled: !!mint,
    queryKey: ['gapwatch', 'decimals', mint],
    queryFn: async () => (await mainnetRpc.getTokenSupply(address(mint!)).send()).value.decimals,
    staleTime: Infinity,
  })
}

/** A quote from Jupiter. With a taker it carries the unsigned transaction the wallet will sign. */
export function useActQuote() {
  return useMutation({
    mutationFn: async (p: { side: ActSide; mint: string; amount: bigint; taker?: string }): Promise<JupiterOrder> => {
      const [inputMint, outputMint] = p.side === 'buy' ? [USDC_MINT, p.mint] : [p.mint, USDC_MINT]
      const res = await fetch(orderUrl(JUPITER_API_URL, { inputMint, outputMint, amount: p.amount, taker: p.taker }), {
        headers: { accept: 'application/json' },
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        const msg =
          (body as { error?: string; errorMessage?: string }).errorMessage ?? (body as { error?: string }).error
        throw new Error(msg ? `Jupiter: ${msg}` : `Jupiter quote failed: ${res.status}`)
      }
      return parseOrder(body)
    },
  })
}

export interface ActRecord {
  at: string
  side: ActSide
  mint: string
  signature: string
}

export function actLog(): ActRecord[] {
  try {
    return JSON.parse(gapStorage.getString(ACT_LOG_KEY) ?? '[]') as ActRecord[]
  } catch {
    return []
  }
}

/**
 * Ask the wallet to sign the quoted transaction through Mobile Wallet Adapter, on mainnet, then hand
 * it to Jupiter to land. A rejection in the wallet throws before anything is sent. The app never
 * sees a key; it keeps only the signature.
 */
export function useActSign() {
  const { identity } = useMobileWallet()
  return useMutation({
    mutationFn: async ({
      order,
      review,
      mint,
      taker,
    }: {
      order: JupiterOrder
      review: QuoteReview
      mint: string
      taker: string
    }) => {
      if (review.block) throw new Error(`Not signing: ${review.block}`)
      if (!order.transaction) throw new Error('This quote has no transaction to sign. Get a new quote.')
      const tx = getTransactionDecoder().decode(getBase64Encoder().encode(order.transaction))
      // The quote must need the taker's signature; a transaction for anyone else is never passed on.
      if (!(taker in tx.signatures)) throw new Error('This quote is not for your wallet. Get a new quote.')
      const signed = await transact(async (wallet) => {
        const auth = await wallet
          .authorize({ auth_token: gapStorage.getString(MAINNET_AUTH_KEY) || undefined, chain: MAINNET, identity })
          .catch((e: unknown) => {
            // A revoked or stale token fails the same way as a decline; drop it so the next try asks afresh.
            gapStorage.remove(MAINNET_AUTH_KEY)
            throw e
          })
        gapStorage.set(MAINNET_AUTH_KEY, auth.auth_token)
        const accounts = auth.accounts.map((a) =>
          getAddressDecoder().decode(getBase64Encoder().encode(a.address)).toString(),
        )
        // The quote was built for one account; never ask a different account to sign it.
        if (!accounts.includes(taker)) {
          throw new Error('The wallet authorised a different account than the quote. Get a new quote.')
        }
        const [one] = await wallet.signTransactions({ transactions: [tx] })
        return one
      })
      // Android blocks network for background apps; the wallet hand-back leaves us there briefly.
      await waitForActive()
      const signedTransaction = getBase64Decoder().decode(getTransactionEncoder().encode(signed))
      const res = await fetch(`${JUPITER_API_URL}/execute`, {
        body: JSON.stringify({ requestId: order.requestId, signedTransaction }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      })
      const result = parseExecute(await res.json().catch(() => ({})))
      if (!result.ok || !result.signature) {
        const err = new Error(result.error ?? `Swap failed: ${res.status}`) as Error & { signature?: string }
        err.signature = result.signature
        throw err
      }
      const record: ActRecord = { at: new Date().toISOString(), side: review.side, mint, signature: result.signature }
      gapStorage.set(ACT_LOG_KEY, JSON.stringify([record, ...actLog()].slice(0, 20)))
      return record
    },
  })
}

export const explorerTx = (signature: string) => `https://solscan.io/tx/${signature}`
export { USDC_DECIMALS }
