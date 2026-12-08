import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { base58Decode, base58Encode, verifySignIn, type SignedSession } from './siws.ts'

const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64')
const now = new Date('2026-12-08T22:30:00Z')
const opts = { domain: 'reddi-afterhours', now, maxAgeMs: 5 * 60_000 }

async function signed(over: { domain?: string; issuedAt?: Date; expires?: Date; addressInText?: string } = {}) {
  const kp = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))
  const address = base58Encode(raw)
  const issuedAt = over.issuedAt ?? new Date(now.getTime() - 10_000)
  const expires = over.expires ?? new Date(issuedAt.getTime() + 60_000)
  const text = [
    `${over.domain ?? 'reddi-afterhours'} wants you to sign in with your Solana account:`,
    over.addressInText ?? address,
    '',
    'Save my GapWatch alerts',
    '',
    'Version: 1',
    'Chain ID: solana:devnet',
    'Nonce: abc123',
    `Issued At: ${issuedAt.toISOString()}`,
    `Expiration Time: ${expires.toISOString()}`,
  ].join('\n')
  const message = new TextEncoder().encode(text)
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, kp.privateKey, message))
  return { session: { address, signedMessage: b64(message), signature: b64(sig) } as SignedSession, sig, message }
}

describe('sign in with Solana', () => {
  it('round-trips base58 including leading zeros', () => {
    const b = new Uint8Array([0, 0, 1, 2, 255])
    assert.deepEqual(base58Decode(base58Encode(b)), b)
  })

  it('@SC-005-01 accepts a fresh, correctly signed sign-in', async () => {
    const { session } = await signed()
    assert.deepEqual(await verifySignIn(session, opts), { ok: true, address: session.address })
  })

  it('@SC-005-02 refuses a signature from another key', async () => {
    const a = await signed()
    const b = await signed()
    const forged = { ...a.session, signature: b.session.signature }
    assert.deepEqual(await verifySignIn(forged, opts), { ok: false, reason: 'bad signature' })
  })

  it('refuses wrong domain, a different address in the text, stale and expired messages', async () => {
    assert.equal((await verifySignIn((await signed({ domain: 'evil.app' })).session, opts)).ok, false)
    const other = (await signed()).session.address
    assert.deepEqual(await verifySignIn((await signed({ addressInText: other })).session, opts), {
      ok: false,
      reason: 'address mismatch',
    })
    const old = new Date(now.getTime() - 11 * 60_000)
    assert.deepEqual(await verifySignIn((await signed({ issuedAt: old, expires: now })).session, opts), {
      ok: false,
      reason: 'stale',
    })
    const expired = new Date(now.getTime() - 6 * 60_000)
    assert.deepEqual(
      await verifySignIn(
        (await signed({ issuedAt: new Date(now.getTime() - 7 * 60_000), expires: expired })).session,
        opts,
      ),
      {
        ok: false,
        reason: 'expired',
      },
    )
    assert.deepEqual(await verifySignIn({ address: 'x', signedMessage: '', signature: '' }, opts), {
      ok: false,
      reason: 'malformed',
    })
  })

  it('allows a phone clock up to 5 minutes off, either way', async () => {
    const fast = new Date(now.getTime() + 4 * 60_000)
    assert.equal((await verifySignIn((await signed({ issuedAt: fast })).session, opts)).ok, true)
    const slow = new Date(now.getTime() - 2 * 60_000)
    assert.equal((await verifySignIn((await signed({ issuedAt: slow })).session, opts)).ok, true)
    const tooFast = new Date(now.getTime() + 6 * 60_000)
    assert.deepEqual(await verifySignIn((await signed({ issuedAt: tooFast })).session, opts), {
      ok: false,
      reason: 'stale',
    })
  })
})
