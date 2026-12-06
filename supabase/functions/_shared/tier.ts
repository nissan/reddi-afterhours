/**
 * Scan tiers (issue #9, UC-008). Seeker Genesis Token holders get a 1-minute board; everyone else
 * gets the 5-minute scan. Enforced on the server: the app cannot ask for a faster tier.
 */
export type Tier = 'standard' | 'genesis'

export const SCAN_INTERVAL_MS: Record<Tier, number> = { standard: 5 * 60_000, genesis: 60_000 }

/** Slack for cron jitter, so a scan 58 s after the last one still counts as due. */
const JITTER_MS = 5_000

export function tierFor(hasGenesisToken: boolean): Tier {
  return hasGenesisToken ? 'genesis' : 'standard'
}

/**
 * The fast cron calls the scan every minute. It only spends CoinGecko calls when at least one
 * Genesis holder is watching and the board is about a minute old.
 */
export function fastScanDue(genesisWatchers: number, lastScanAt: Date | null, now: Date): boolean {
  if (genesisWatchers <= 0) return false
  if (!lastScanAt) return true
  return now.getTime() - lastScanAt.getTime() >= SCAN_INTERVAL_MS.genesis - JITTER_MS
}
