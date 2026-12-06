import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { rawSignature, rawSignedMessage } from './sign-in-bytes.ts'

const enc = new TextEncoder()
const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b))
const sig = Uint8Array.from({ length: 64 }, (_, i) => (i * 37) % 256)
const msg = enc.encode(
  'reddi-afterhours wants you to sign in with your Solana account:\nAbc\n\nSave my GapWatch alert settings',
)

describe('sign-in bytes from wallet-ui', () => {
  it('recovers a signature that arrived as base64 text bytes', () => {
    assert.deepEqual(rawSignature(enc.encode(toB64(sig))), sig)
  })
  it('keeps a raw 64-byte signature', () => {
    assert.deepEqual(rawSignature(sig), sig)
  })
  it('recovers a signed message that arrived as base64 text bytes', () => {
    assert.deepEqual(rawSignedMessage(enc.encode(toB64(msg))), msg)
  })
  it('keeps a raw SIWS message', () => {
    assert.deepEqual(rawSignedMessage(msg), msg)
  })
})
