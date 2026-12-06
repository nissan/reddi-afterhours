import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { hasGenesisToken, isGenesisMint, SGT_GROUP_ADDRESS, TOKEN_2022_PROGRAM, type RpcCall } from './genesis.ts'

const mint = (group: string, pointer = group, owner = TOKEN_2022_PROGRAM) => ({
  owner,
  data: {
    parsed: {
      type: 'mint',
      info: {
        extensions: [
          { extension: 'metadataPointer', state: { metadataAddress: pointer } },
          { extension: 'tokenGroupMember', state: { group, memberNumber: 1234 } },
        ],
      },
    },
  },
})

describe('Seeker Genesis Token check (SC-008-01)', () => {
  it('recognises a Genesis mint and rejects look-alikes', () => {
    assert.equal(isGenesisMint(mint(SGT_GROUP_ADDRESS)), true)
    assert.equal(isGenesisMint(mint('OtherGroup1111111111111111111111111111111111')), false)
    assert.equal(isGenesisMint(mint(SGT_GROUP_ADDRESS, 'Elsewhere111111111111111111111111111111111')), false)
    assert.equal(isGenesisMint(mint(SGT_GROUP_ADDRESS, SGT_GROUP_ADDRESS, 'Tokenkeg')), false)
    assert.equal(isGenesisMint(null), false)
  })

  it('finds a held Genesis token and ignores empty accounts', async () => {
    const calls: string[] = []
    const rpc =
      (accounts: { mint: string; amount: string }[], mints: Record<string, unknown>): RpcCall =>
      async (method, params) => {
        calls.push(method)
        if (method === 'getTokenAccountsByOwner')
          return {
            value: accounts.map((a) => ({
              account: { data: { parsed: { info: { mint: a.mint, tokenAmount: { amount: a.amount } } } } },
            })),
          }
        return { value: (params[0] as string[]).map((m) => mints[m] ?? null) }
      }
    assert.equal(await hasGenesisToken(rpc([{ mint: 'S', amount: '1' }], { S: mint(SGT_GROUP_ADDRESS) }), 'w'), true)
    assert.equal(await hasGenesisToken(rpc([{ mint: 'S', amount: '0' }], { S: mint(SGT_GROUP_ADDRESS) }), 'w'), false)
    calls.length = 0
    assert.equal(await hasGenesisToken(rpc([], {}), 'w'), false)
    assert.deepEqual(calls, ['getTokenAccountsByOwner'])
  })
})
