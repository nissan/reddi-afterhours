/**
 * Verify a Sign In With Solana result on the backend (issue #6). Dependency-free: WebCrypto
 * Ed25519 exists in Deno and Node 22, so the same code runs in both.
 */

export interface SignedSession {
  /** Base58 wallet address. */
  address: string
  /** Base64 of the exact bytes the wallet signed. */
  signedMessage: string
  /** Base64 Ed25519 signature. */
  signature: string
}

export type Verified = { ok: true; address: string } | { ok: false; reason: string }

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

export function base58Decode(s: string): Uint8Array {
  let n = 0n
  for (const c of s) {
    const i = B58.indexOf(c)
    if (i < 0) throw new Error('bad base58')
    n = n * 58n + BigInt(i)
  }
  const bytes: number[] = []
  while (n > 0n) {
    bytes.unshift(Number(n % 256n))
    n /= 256n
  }
  for (const c of s) {
    if (c !== '1') break
    bytes.unshift(0)
  }
  return new Uint8Array(bytes)
}

export function base58Encode(b: Uint8Array): string {
  let n = 0n
  for (const x of b) n = n * 256n + BigInt(x)
  let s = ''
  while (n > 0n) {
    s = B58[Number(n % 58n)] + s
    n /= 58n
  }
  for (const x of b) {
    if (x !== 0) break
    s = '1' + s
  }
  return s
}

const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

/** Fields of the SIWS text the backend relies on. */
export function parseSignInMessage(
  text: string,
): { domain: string; address: string; fields: Record<string, string> } | null {
  const lines = text.split('\n')
  const m = /^(\S+) wants you to sign in with your Solana account:$/.exec(lines[0] ?? '')
  if (!m) return null
  const fields: Record<string, string> = {}
  for (const l of lines.slice(2)) {
    const i = l.indexOf(': ')
    if (i > 0) fields[l.slice(0, i)] = l.slice(i + 2)
  }
  return { domain: m[1], address: (lines[1] ?? '').trim(), fields }
}

/** Phone clocks drift (emulators especially), so times in the message get this much leeway either way. */
export const CLOCK_SKEW_MS = 5 * 60_000

export async function verifySignIn(
  s: SignedSession,
  opts: { domain: string; now: Date; maxAgeMs: number },
): Promise<Verified> {
  let message: Uint8Array
  let signature: Uint8Array
  let key: Uint8Array
  try {
    message = fromBase64(s.signedMessage)
    signature = fromBase64(s.signature)
    key = base58Decode(s.address)
  } catch {
    return { ok: false, reason: 'malformed' }
  }
  if (key.length !== 32 || signature.length !== 64) return { ok: false, reason: 'malformed' }
  const parsed = parseSignInMessage(new TextDecoder().decode(message))
  if (!parsed) return { ok: false, reason: 'not a sign-in message' }
  if (parsed.domain !== opts.domain) return { ok: false, reason: 'wrong domain' }
  if (parsed.address !== s.address) return { ok: false, reason: 'address mismatch' }
  const issued = Date.parse(parsed.fields['Issued At'] ?? '')
  const t = opts.now.getTime()
  if (!Number.isFinite(issued) || t - issued > opts.maxAgeMs + CLOCK_SKEW_MS || issued - t > CLOCK_SKEW_MS) {
    return { ok: false, reason: 'stale' }
  }
  const expires = Date.parse(parsed.fields['Expiration Time'] ?? '')
  if (Number.isFinite(expires) && expires + CLOCK_SKEW_MS < t) return { ok: false, reason: 'expired' }
  const pub = await crypto.subtle.importKey('raw', key as BufferSource, { name: 'Ed25519' }, false, ['verify'])
  const good = await crypto.subtle.verify({ name: 'Ed25519' }, pub, signature as BufferSource, message as BufferSource)
  return good ? { ok: true, address: s.address } : { ok: false, reason: 'bad signature' }
}
