/**
 * Turn a wallet or sign-in error into a line a judge can act on.
 * Mobile Wallet Adapter errors arrive as "<code>/<text>" (e.g. "-1/authorization request failed"
 * when the user declines), and release builds prefix minified class names ("yi: Unable to connect
 * to websocket server" when the wallet never opens its session).
 */
export const CANCELLED = 'Sign-in cancelled in your wallet. Nothing was saved.'
export const UNREACHABLE = "Couldn't reach your wallet. Open and unlock it, then try again."
export const NO_WALLET = 'No Solana wallet found on this phone. Install one (e.g. Solflare or Phantom) and try again.'

export function friendlySignInError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '')
  const text = raw.replace(/^[A-Za-z_$][\w$]{0,3}:\s+/, '').trim()
  if (/^-[13]\//.test(text) || /declin|reject|cancel|not signed|authorization request failed/i.test(text))
    return CANCELLED
  if (/no (installed )?wallet|wallet not found|ERROR_WALLET_NOT_FOUND|activity not found/i.test(text)) return NO_WALLET
  if (/websocket|session (terminated|closed)|timed? ?out|association/i.test(text)) return UNREACHABLE
  return text || 'Sign-in failed. Please try again.'
}
