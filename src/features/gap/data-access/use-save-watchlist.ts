import { getAddressDecoder, getBase64Decoder, getBase64Encoder } from '@solana/kit'
import { useMutation } from '@tanstack/react-query'
import { AppState } from 'react-native'
import { transact, useMobileWallet, type SolanaClusterId } from '@wallet-ui/react-native-kit'

import type { Thresholds } from '@/features/gap/gap-engine'
import { GAPWATCH_API_URL } from '@/features/gap/data-access/use-quotes'
import { createSignInSession } from '@/features/wallet/util/create-sign-in-session'
import { createSignInPayload } from '@/features/wallet/util/create-sign-in-payload'
import { rawSignature, rawSignedMessage } from '@/features/gap/sign-in-bytes'
import type { Tier } from '@/features/gap/tier'

export const SAVE_STATEMENT = 'Save my GapWatch alert settings'
/** Sign-in chain: a message signature only, so mainnet moves no funds. */
export const SIGN_IN_CHAIN = 'solana:mainnet' as SolanaClusterId

/** Sign in with the wallet (no funds, no transaction), then save thresholds to the backend. */
export function useSaveWatchlist() {
  const { identity } = useMobileWallet()

  return useMutation({
    mutationFn: async ({ thresholds, stocks }: { thresholds: Thresholds; stocks: string[] }) => {
      // One-hop Sign In With Solana on mainnet: the wallet picks the account and signs a message only
      // (no transaction, no fee). Mainnet because Phantom refuses devnet requests unless the user turns
      // on Testnet mode, and Solflare and Seeker default to mainnet too (#45, Nissan 8 Dec). Never send a
      // remembered account or auth token: that broke switching wallets (Phantom got Solflare's address).
      const payload = createSignInPayload({
        cluster: SIGN_IN_CHAIN,
        session: createSignInSession(),
        statement: SAVE_STATEMENT,
      })
      const auth = await transact((wallet) =>
        wallet.authorize({ chain: SIGN_IN_CHAIN, identity, sign_in_payload: payload }),
      )
      const result = auth.sign_in_result
      if (!result) throw new Error('Your wallet did not return a sign-in. Try another wallet.')
      const b64 = getBase64Decoder()
      const bytes = getBase64Encoder()
      const session = {
        address: getAddressDecoder().decode(bytes.encode(result.address)).toString(),
        signedMessage: b64.decode(rawSignedMessage(Uint8Array.from(bytes.encode(result.signed_message)))),
        signature: b64.decode(rawSignature(Uint8Array.from(bytes.encode(result.signature)))),
      }
      if (!GAPWATCH_API_URL) return { address: session.address, saved: 'device' as const, tier: undefined }
      // Android blocks network for background apps; the wallet hand-back leaves us in the
      // background for a moment, so wait to be in front and retry once on a network error.
      await waitForActive()
      const post = () =>
        fetch(`${GAPWATCH_API_URL}/watchlist`, {
          body: JSON.stringify({ session, stocks, thresholds }),
          headers: { 'content-type': 'application/json' },
          method: 'POST',
        })
      const res = await post().catch(async () => {
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS))
        await waitForActive()
        return post()
      })
      const body = (await res.json().catch(() => ({}))) as { error?: string; tier?: Tier }
      if (!res.ok) throw new Error(body.error ?? `Save failed: ${res.status}`)
      return { address: session.address, saved: 'server' as const, tier: body.tier ?? 'standard' }
    },
  })
}

const ACTIVE_TIMEOUT_MS = 5000
const RETRY_DELAY_MS = 1500

/** Resolve once the app is in the foreground (or after a timeout, so a save never hangs). */
export function waitForActive(timeoutMs = ACTIVE_TIMEOUT_MS): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      sub.remove()
      resolve()
    }
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') done()
    })
    const timer = setTimeout(done, timeoutMs)
  })
}
