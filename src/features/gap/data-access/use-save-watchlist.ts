import { getBase64Decoder } from '@solana/kit'
import { useMutation } from '@tanstack/react-query'
import { AppState } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import type { Thresholds } from '@/features/gap/gap-engine'
import { GAPWATCH_API_URL } from '@/features/gap/data-access/use-quotes'
import { createSignInSession } from '@/features/wallet/util/create-sign-in-session'
import { executeWalletSignIn } from '@/features/wallet/util/execute-wallet-sign-in'
import { rawSignature, rawSignedMessage } from '@/features/gap/sign-in-bytes'
import type { Tier } from '@/features/gap/tier'

export const SAVE_STATEMENT = 'Save my GapWatch alert settings'

/** Sign in with the wallet (no funds, no transaction), then save thresholds to the backend. */
export function useSaveWatchlist() {
  const wallet = useMobileWallet()
  const { cluster } = useAppCluster()

  return useMutation({
    mutationFn: async ({ thresholds, stocks }: { thresholds: Thresholds; stocks: string[] }) => {
      // No wallet connected yet: one-hop Sign In With Solana (authorize + sign in one screen,
      // wallet picks the account). Connected: request that account and check the wallet used it.
      const result = await executeWalletSignIn({
        account: wallet.account ?? undefined,
        cluster: cluster.id,
        session: createSignInSession(),
        signIn: wallet.signIn,
        statement: SAVE_STATEMENT,
      })
      const b64 = getBase64Decoder()
      const session = {
        address: result.account.address.toString(),
        signedMessage: b64.decode(rawSignedMessage(result.signedMessage)),
        signature: b64.decode(rawSignature(result.signature)),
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
