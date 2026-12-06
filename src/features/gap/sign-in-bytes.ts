/**
 * @wallet-ui/react-native-kit 4.4.1 converts MWA's base64 sign-in result with TextEncoder, so the
 * "bytes" it returns are the base64 text itself. Recover the raw bytes, and stay correct if the
 * library is fixed and starts returning raw bytes.
 */

const decoder = new TextDecoder()

function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

/** An Ed25519 signature is 64 raw bytes; anything else is treated as its base64 text. */
export function rawSignature(bytes: Uint8Array): Uint8Array {
  if (bytes.length === 64) return bytes
  const text = decoder.decode(bytes)
  if (!BASE64.test(text)) return bytes
  return fromBase64(text)
}

/** A SIWS message starts with "<domain> wants you to sign in"; otherwise decode it from base64. */
export function rawSignedMessage(bytes: Uint8Array): Uint8Array {
  const text = decoder.decode(bytes)
  if (text.includes(' wants you to sign in with your Solana account:')) return bytes
  if (!BASE64.test(text)) return bytes
  return fromBase64(text)
}
