/**
 * Seeker Genesis Token check over plain JSON-RPC (issue #9). Mirrors
 * @solana-mobile/skr-genesis-token's rules without bundling @solana/kit, which made the Supabase
 * function too large to bundle: a held Token-2022 mint whose TokenGroupMember group and
 * MetadataPointer both point at the SGT group.
 */
export const SGT_GROUP_ADDRESS = 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te'
export const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'

export type RpcCall = (method: string, params: unknown[]) => Promise<unknown>

interface ParsedExtension {
  extension: string
  state?: { group?: string; metadataAddress?: string }
}

/** True when the parsed mint is a Seeker Genesis Token. */
export function isGenesisMint(account: unknown): boolean {
  const a = account as {
    owner?: string
    data?: { parsed?: { type?: string; info?: { extensions?: ParsedExtension[] } } }
  } | null
  if (!a || a.owner !== TOKEN_2022_PROGRAM || a.data?.parsed?.type !== 'mint') return false
  const ext = a.data.parsed.info?.extensions ?? []
  const group = ext.find((e) => e.extension === 'tokenGroupMember')?.state?.group
  const pointer = ext.find((e) => e.extension === 'metadataPointer')?.state?.metadataAddress
  return group === SGT_GROUP_ADDRESS && pointer === SGT_GROUP_ADDRESS
}

export async function hasGenesisToken(rpc: RpcCall, owner: string): Promise<boolean> {
  const accounts = (await rpc('getTokenAccountsByOwner', [
    owner,
    { programId: TOKEN_2022_PROGRAM },
    { commitment: 'confirmed', encoding: 'jsonParsed' },
  ])) as { value: { account: { data: { parsed: { info: { mint: string; tokenAmount: { amount: string } } } } } }[] }
  const mints = [
    ...new Set(
      accounts.value
        .map((v) => v.account.data.parsed.info)
        .filter((i) => i.tokenAmount.amount !== '0')
        .map((i) => i.mint),
    ),
  ]
  for (let i = 0; i < mints.length; i += 100) {
    const res = (await rpc('getMultipleAccounts', [
      mints.slice(i, i + 100),
      { commitment: 'confirmed', encoding: 'jsonParsed' },
    ])) as { value: unknown[] }
    if (res.value.some(isGenesisMint)) return true
  }
  return false
}

/** Minimal JSON-RPC over fetch. */
export function jsonRpc(url: string): RpcCall {
  return async (method, params) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
    const body = (await res.json()) as { result?: unknown; error?: { message?: string } }
    if (!res.ok || body.error) throw new Error(`rpc ${method}: ${body.error?.message ?? res.status}`)
    return body.result
  }
}
