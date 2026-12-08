import { address } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useEffect, useMemo, useRef } from 'react'

import { gapStorage } from '@/features/gap/data-access/gap-storage'
import {
  heldTokens,
  matchHoldings,
  parseTokenAccounts,
  TOKEN_2022_PROGRAM,
  TOKEN_PROGRAM,
  type HeldTokens,
} from '@/features/gap/holdings'
import type { QuotesPayload } from '@/features/gap/quotes'
import { mainnetRpc } from '@/features/wallet/data-access/mainnet-rpc'

const HELD_KEY = 'holdings:v1'

interface StoredHoldings {
  owner: string
  held: HeldTokens
  at: string
}

/** The last holdings read for the connected wallet; the background alert task reads this. */
export function cachedHeld(): HeldTokens {
  const raw = gapStorage.getString(HELD_KEY)
  if (!raw) return {}
  try {
    return (JSON.parse(raw) as StoredHoldings).held ?? {}
  } catch {
    return {}
  }
}

/**
 * Wrappers trade on mainnet, so holdings are read there whichever cluster the app targets, with the
 * same public RPC as the .skr and Genesis checks. Both token programs: xStocks are Token-2022,
 * other issuers may use the classic program.
 */
export async function fetchHeld(owner: string): Promise<HeldTokens> {
  const read = (programId: string) =>
    mainnetRpc
      .getTokenAccountsByOwner(address(owner), { programId: address(programId) }, { encoding: 'jsonParsed' })
      .send()
  const [classic, t22] = await Promise.all([read(TOKEN_PROGRAM), read(TOKEN_2022_PROGRAM)])
  const held = heldTokens([...parseTokenAccounts(classic.value), ...parseTokenAccounts(t22.value)])
  gapStorage.set(HELD_KEY, JSON.stringify({ owner, held, at: new Date().toISOString() } satisfies StoredHoldings))
  return held
}

/** Forget cached holdings, e.g. when the wallet disconnects. */
export function clearHeld() {
  gapStorage.remove(HELD_KEY)
}

export function useHoldings(board: QuotesPayload | undefined) {
  const { account } = useMobileWallet()
  const owner = account?.address.toString()
  // After a disconnect, background alerts must stop quoting dollars for a wallet no longer here.
  const seen = useRef(owner)
  useEffect(() => {
    if (seen.current && !owner) clearHeld()
    seen.current = owner
  }, [owner])
  const query = useQuery({
    enabled: !!owner,
    queryKey: ['gapwatch', 'holdings', owner],
    queryFn: () => fetchHeld(owner!),
    refetchInterval: 5 * 60_000,
  })
  const rows = useMemo(() => (query.data && board ? matchHoldings(query.data, board) : []), [query.data, board])
  return { owner, rows, held: query.data ?? {}, query }
}
