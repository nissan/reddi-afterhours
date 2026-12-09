/**
 * Verify a provider-signed RAP receipt in the reader's own browser (#42, SC-023-03/04).
 *
 * The page gets the canonical receipt bytes and the ed25519 signature, and checks
 * the signature with WebCrypto against the provider's published key (its payee
 * wallet from the offer). Everything the panel then shows about the charge is
 * read from the bytes that verified, so altered bytes can never show as verified.
 */

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** Base58 (Bitcoin alphabet) to bytes, or undefined for a non-base58 string. */
export function base58(text: string): Uint8Array<ArrayBuffer> | undefined {
  let n = 0n;
  for (const ch of text) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) return undefined;
    n = n * 58n + BigInt(i);
  }
  const bytes: number[] = [];
  while (n > 0n) {
    bytes.unshift(Number(n % 256n));
    n /= 256n;
  }
  for (const ch of text) {
    if (ch !== "1") break;
    bytes.unshift(0);
  }
  return new Uint8Array(bytes);
}

function base64(text: string): Uint8Array<ArrayBuffer> | undefined {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return undefined;
  const bin = atob(text);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export interface ReceiptFacts {
  model: string;
  budget?: string;
  payer?: string;
  network?: string;
  sequence?: string;
  inputTokens?: string;
  outputTokens?: string;
  /** Running total this provider has charged the Budget, in base units. */
  cumulativeCost?: string;
  issuedAt?: string;
  requestHash: string;
  responseHash: string;
}

export type ReceiptCheck =
  | { ok: true; facts: ReceiptFacts }
  | { ok: false; reason: string };

/**
 * Check one signed receipt. `expect.provider` is the key the signature must verify
 * against; `expect.budget` is the Budget the brief says paid for the call.
 */
export async function verifyReceipt(
  signed: { canonical: string; signature: string },
  expect: { provider: string; budget?: string },
  subtle: SubtleCrypto | undefined = globalThis.crypto?.subtle,
): Promise<ReceiptCheck> {
  if (!subtle) return { ok: false, reason: "this browser has no WebCrypto; nothing was verified" };
  const key = base58(expect.provider);
  if (!key || key.length !== 32) return { ok: false, reason: "the provider key is not a Solana address" };
  const sig = base64(signed.signature);
  if (!sig || sig.length !== 64) return { ok: false, reason: "the signature is not 64 bytes of base64" };
  let valid = false;
  try {
    const pub = await subtle.importKey("raw", key, { name: "Ed25519" }, false, ["verify"]);
    valid = await subtle.verify({ name: "Ed25519" }, pub, sig, new TextEncoder().encode(signed.canonical));
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/algorithm|not supported|unrecognized/i.test(msg)) return { ok: false, reason: "this browser cannot check ed25519 signatures; nothing was verified" };
    return { ok: false, reason: `verification error: ${msg}` };
  }
  if (!valid) return { ok: false, reason: "the signature does not match these receipt bytes and the provider's key" };
  let r: Record<string, unknown>;
  try {
    r = JSON.parse(signed.canonical) as Record<string, unknown>;
  } catch {
    return { ok: false, reason: "the signed bytes are not a receipt" };
  }
  if (r.providerId !== expect.provider) return { ok: false, reason: "the receipt names a different provider" };
  const budget = (r.budget as { address?: string } | undefined)?.address;
  if (expect.budget && budget !== expect.budget) return { ok: false, reason: `the receipt names Budget ${budget ?? "none"}, not this brief's` };
  const s = (r.session ?? {}) as Record<string, string | undefined>;
  return {
    ok: true,
    facts: {
      model: String(r.declaredModel ?? ""),
      ...(budget ? { budget } : {}),
      ...(s.payer ? { payer: s.payer } : {}),
      ...(s.network ? { network: s.network } : {}),
      ...(s.sequence ? { sequence: s.sequence } : {}),
      ...(s.inputTokens ? { inputTokens: s.inputTokens } : {}),
      ...(s.outputTokens ? { outputTokens: s.outputTokens } : {}),
      ...(s.cumulativeCost ? { cumulativeCost: s.cumulativeCost } : {}),
      ...(typeof r.issuedAt === "string" ? { issuedAt: r.issuedAt } : {}),
      requestHash: String(r.requestHash ?? ""),
      responseHash: String(r.responseHash ?? ""),
    },
  };
}
