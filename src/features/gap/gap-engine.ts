/**
 * GapWatch gap engine (issue #3, AH-002).
 *
 * Dependency-free on purpose: the app and the scanning backend import the same file, so a gap
 * shown on the phone is computed exactly like the gap that triggered its push.
 */

// ---------------------------------------------------------------------------------------------
// NYSE session calendar
// ---------------------------------------------------------------------------------------------

/** Source: nyse.com/markets/hours-calendars, read 5 Dec 2026. Early closes are not modelled. */
export const CALENDAR_VERSION = 'nyse-2026-2027@2026-12-05'
const HOLIDAYS: Record<string, string> = {
  '2026-01-01': "New Year's Day",
  '2026-01-19': 'Martin Luther King Jr. Day',
  '2026-02-16': "Washington's Birthday",
  '2026-04-03': 'Good Friday',
  '2026-05-25': 'Memorial Day',
  '2026-06-19': 'Juneteenth',
  '2026-07-03': 'Independence Day (observed)',
  '2026-09-07': 'Labor Day',
  '2026-11-26': 'Thanksgiving Day',
  '2026-12-25': 'Christmas Day',
  '2027-01-01': "New Year's Day",
  '2027-01-18': 'Martin Luther King Jr. Day',
  '2027-02-15': "Washington's Birthday",
  '2027-03-26': 'Good Friday',
}

export type Session = 'regular' | 'pre' | 'after' | 'overnight' | 'weekend' | 'holiday'

const nyFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  weekday: 'short',
})

export function newYorkParts(t: Date): { date: string; minutes: number; weekday: string } {
  const p = Object.fromEntries(nyFormat.formatToParts(t).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute), weekday: p.weekday }
}

const PRE = 4 * 60
const OPEN = 9 * 60 + 30
const CLOSE = 16 * 60
const LATE = 20 * 60

/** The US equity session at time `t`. Weekend runs from Friday 20:00 to Sunday 20:00 New York time. */
export function sessionAt(t: Date): { session: Session; holiday?: string } {
  const { date, minutes, weekday } = newYorkParts(t)
  if (weekday === 'Sat' || (weekday === 'Sun' && minutes < LATE) || (weekday === 'Fri' && minutes >= LATE)) {
    return { session: 'weekend' }
  }
  const holiday = HOLIDAYS[date]
  if (holiday && weekday !== 'Sun') return { session: 'holiday', holiday }
  if (minutes >= LATE || minutes < PRE) return { session: 'overnight' }
  if (minutes < OPEN) return { session: 'pre' }
  if (minutes < CLOSE) return { session: 'regular' }
  return { session: 'after' }
}

// ---------------------------------------------------------------------------------------------
// Issuer profiles (docs/PITCH.md has the sources)
// ---------------------------------------------------------------------------------------------

export type IssuerId = 'xstocks' | 'ondo' | 'backpack' | 'securitize'
export type Redemption = 'open' | 'closed' | 'unknown'

export interface IssuerProfile {
  id: IssuerId
  name: string
  /** Who can mint or redeem with the issuer. */
  redeemers: string
  /** Whether a primary-market redemption path is open in this session. */
  redemption(session: Session): Redemption
  /** Whether the wrapper has a quoted onchain market in this session. */
  quoted(session: Session): boolean
  /** How corporate actions reach holders. */
  corporateActions: string
  source: string
}

const weekdaySession = (s: Session) => s !== 'weekend' && s !== 'holiday'

export const ISSUERS: Record<IssuerId, IssuerProfile> = {
  xstocks: {
    id: 'xstocks',
    name: 'xStocks (Backed)',
    redeemers: 'Eligible accounts, through Backed, for a fee',
    // Sold 24/5 by venues such as Kraken; the issuer hedges while the share trades.
    redemption: (s) => (weekdaySession(s) ? 'open' : 'closed'),
    quoted: () => true,
    corporateActions: 'Dividends reinvested; Token-2022 scaled UI multiplier',
    source: 'https://www.kraken.com/uk/legal/xstocks',
  },
  ondo: {
    id: 'ondo',
    name: 'Ondo Global Markets',
    redeemers: "KYC'd eligible non-US investors",
    // 24/7 instant mint and redeem since June 2026, with pauses between sessions and at limits.
    redemption: () => 'open',
    quoted: () => true,
    corporateActions: 'Dividends reinvested into the stock',
    source: 'https://docs.ondo.finance/ondo-global-markets/overview',
  },
  backpack: {
    id: 'backpack',
    name: 'Backpack Securities',
    redeemers: 'Onboarded eligible holders, for real shares',
    // Broker trades Sunday 20:00 to Friday 20:00 ET; redemption hours are not published.
    redemption: (s) => (weekdaySession(s) ? 'unknown' : 'closed'),
    quoted: () => true,
    corporateActions: 'Dividends reinvested by rebase',
    source: 'https://support.backpack.exchange/backpack-securities/tokenized-securities',
  },
  securitize: {
    id: 'securitize',
    name: 'Securitize',
    redeemers: "KYC'd eligible US, EU and permitted investors; conversion only where the company opts in",
    redemption: () => 'closed',
    // Jump Trading quotes on Solana only during extended US hours for now.
    quoted: (s) => s === 'pre' || s === 'regular' || s === 'after',
    corporateActions: 'Dividends and, where the class has them, voting rights',
    source:
      'https://investors.securitize.io/news/news-details/2026/Securitize-Launches-Global-Onchain-Trading-of-U-S--Stocks-with-Security-Entitlements/default.aspx',
  },
}

// ---------------------------------------------------------------------------------------------
// Gap
// ---------------------------------------------------------------------------------------------

/** Pools under this reserve are noise: one small trade can move them. */
export const THIN_POOL_USD = 10_000
/** A reference older than this is labelled "last close" with its time. */
export const LIVE_REFERENCE_MS = 15 * 60 * 1000

export interface WrapperQuote {
  issuer: IssuerId
  mint: string
  symbol: string
  /** CoinGecko price for one token as quoted, or null when CoinGecko has none. */
  priceUsd: number | null
  /**
   * Shares represented by one quoted token, from the Token-2022 scaled UI multiplier or the
   * issuer's rebase. 1 when there has been no corporate action.
   */
  sharesPerToken: number
  /** Liquidity of the wrapper's main pool (both sides), or null when unknown. */
  reserveUsd: number | null
  paused?: boolean
  /** The token's own CoinGecko image (company logo in the issuer's style), when it has one. */
  image?: string
  /** The issuer's CoinGecko image, when it has one. */
  issuerImage?: string
  /**
   * Set when CoinGecko's price was implausible and nothing on the board confirmed it (#80). The
   * price is then moved here and `priceUsd` is null, so older apps fold the wrapper as unpriced.
   */
  suspect?: SuspectPrice
}

export interface SuspectPrice {
  /** CoinGecko's price for one token, as received. */
  priceUsd: number
  /** The gap that price would make, in percent. */
  gapPct: number
  reason: 'implausible-gap'
}

export interface Reference {
  /** Price of one real share from CoinGecko /derivatives/underlyings. */
  priceUsd: number
  at: Date
}

export type GapState = 'ok' | 'no-price' | 'thin' | 'market-closed' | 'suspect'

export interface GapReading {
  quote: WrapperQuote
  session: Session
  state: GapState
  /** Fractional gap, e.g. 0.031 for +3.1%; null when there is no price. */
  gap: number | null
  /** The share price scaled to one token. */
  fairTokenUsd: number
  reference: { label: 'live' | 'last-close'; at: Date }
  redemption: Redemption
}

// ---------------------------------------------------------------------------------------------
// Plausibility (#80)
// ---------------------------------------------------------------------------------------------

/** A gap wider than this, in percent, needs another wrapper of the same stock to back it up. */
export const SUSPECT_GAP_PCT = 25
/** Two wrappers back each other up when their prices per share agree within this, in percent. */
export const PEER_AGREE_PCT = 10

/**
 * Marks prices no pool could fill. On 10 Dec 2026 CoinGecko's onchain token price for Backpack's
 * SKHY read $110,112.68 while every pool traded near $133 and the share was $132.11: a +82,474% gap
 * on a deep pool, which the thin-pool rule cannot catch. A priced wrapper on a pool of at least
 * THIN_POOL_USD whose gap passes SUSPECT_GAP_PCT is kept only if another such wrapper of the same
 * stock prices the share within PEER_AGREE_PCT of it (a real dislocation moves every wrapper).
 * Otherwise its price moves to `suspect` and `priceUsd` becomes null. Pure and idempotent.
 */
export function screenImplausible(wrappers: WrapperQuote[], refUsd: number): WrapperQuote[] {
  const perShare = (w: WrapperQuote) =>
    w.priceUsd !== null && !w.suspect && w.sharesPerToken > 0 && (w.reserveUsd ?? 0) >= THIN_POOL_USD
      ? w.priceUsd / w.sharesPerToken
      : null
  if (!(refUsd > 0)) return wrappers
  return wrappers.map((w) => {
    const share = perShare(w)
    if (share === null || w.priceUsd === null) return w
    const gapPct = (share / refUsd - 1) * 100
    if (Math.abs(gapPct) <= SUSPECT_GAP_PCT) return w
    const backed = wrappers.some((o) => {
      const other = o.mint === w.mint ? null : perShare(o)
      return other !== null && Math.abs(other / share - 1) * 100 <= PEER_AGREE_PCT
    })
    if (backed) return w
    return {
      ...w,
      priceUsd: null,
      suspect: { priceUsd: w.priceUsd, gapPct: Math.round(gapPct * 100) / 100, reason: 'implausible-gap' },
    }
  })
}

/** The end of the last regular NYSE session before `t` (holidays and weekends skipped). */
export function lastCloseBefore(t: Date): Date {
  const step = 15 * 60 * 1000
  let x = t.getTime()
  for (let i = 0; i < 4 * 24 * 7 && sessionAt(new Date(x)).session !== 'regular'; i++) x -= step
  while (sessionAt(new Date(x + 60_000)).session === 'regular') x += 60_000
  return new Date(x + 60_000)
}

export function readGap(quote: WrapperQuote, ref: Reference, now: Date): GapReading {
  const { session } = sessionAt(now)
  const issuer = ISSUERS[quote.issuer]
  const fairTokenUsd = ref.priceUsd * quote.sharesPerToken
  const gap = quote.priceUsd === null ? null : quote.priceUsd / fairTokenUsd - 1
  let state: GapState = 'ok'
  if (!issuer.quoted(session)) state = 'market-closed'
  else if (quote.suspect) state = 'suspect'
  else if (quote.priceUsd === null) state = 'no-price'
  else if (quote.reserveUsd === null || quote.reserveUsd < THIN_POOL_USD) state = 'thin'
  const age = now.getTime() - ref.at.getTime()
  // CoinGecko's underlyings price carries no timestamp, so the scan stamps it with the scan time.
  // Observed 6 Dec 2026: it does not move over the weekend. Outside the US sessions it is the last
  // close, whatever the stamp says, so label it with the real close time.
  const closed = session === 'weekend' || session === 'holiday' || session === 'overnight'
  const reference: GapReading['reference'] =
    !closed && age <= LIVE_REFERENCE_MS
      ? { label: 'live', at: ref.at }
      : { label: 'last-close', at: closed ? lastCloseBefore(now) : ref.at }
  return {
    quote,
    session,
    state,
    gap,
    fairTokenUsd,
    reference,
    redemption: issuer.redemption(session),
  }
}

// ---------------------------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------------------------

export type FairValueBand = { kind: 'pct-below'; pct: number } | { kind: 'usd'; maxUsd: number }

export interface Thresholds {
  /** Absolute gap, in percent, that raises a risk alert. */
  riskPct: number
  /** The user's own fair value; a token at or below it raises a buy-in alert. */
  band: FairValueBand
  /** A rise this large with a flat reference is a spike likely to revert. */
  spikePct: number
}

export const DEFAULT_THRESHOLDS: Thresholds = { riskPct: 3, band: { kind: 'pct-below', pct: 2 }, spikePct: 10 }

export type SignalKind = 'risk' | 'buy-in'
export type RiskReason = 'gap' | 'paused' | 'spike-likely-to-revert'

export interface Signal {
  kind: SignalKind
  reason?: RiskReason
  /** Redemption is open, so the gap should have been arbitraged away. */
  unusual: boolean
  /** How far past its threshold the signal is, in percentage points; used for re-arming. */
  marginPct: number
}

export function bandCeilingUsd(band: FairValueBand, fairTokenUsd: number): number {
  return band.kind === 'usd' ? band.maxUsd : fairTokenUsd * (1 - band.pct / 100)
}

export function classify(r: GapReading, t: Thresholds = DEFAULT_THRESHOLDS): Signal[] {
  if (r.state !== 'ok' || r.gap === null || r.quote.priceUsd === null) return []
  const pct = r.gap * 100
  const unusual = r.redemption === 'open'
  if (r.quote.paused) return [{ kind: 'risk', reason: 'paused', unusual: false, marginPct: Infinity }]
  if (pct >= t.spikePct)
    return [{ kind: 'risk', reason: 'spike-likely-to-revert', unusual, marginPct: Math.abs(pct) - t.riskPct }]
  const out: Signal[] = []
  if (Math.abs(pct) >= t.riskPct)
    out.push({ kind: 'risk', reason: 'gap', unusual, marginPct: Math.abs(pct) - t.riskPct })
  const ceiling = bandCeilingUsd(t.band, r.fairTokenUsd)
  if (r.quote.priceUsd <= ceiling) {
    out.push({ kind: 'buy-in', unusual, marginPct: ((ceiling - r.quote.priceUsd) / r.fairTokenUsd) * 100 })
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Alert de-duplication: cooldown plus hysteresis
// ---------------------------------------------------------------------------------------------

/** A fired signal re-arms only after it has fallen this far back inside its threshold. */
export const HYSTERESIS_PCT = 0.5
export const COOLDOWN_MS = 60 * 60 * 1000

export interface ArmState {
  /** Fired and not yet re-armed. */
  latched: boolean
  lastFiredAt?: number
}

export type AlertMemory = Record<string, ArmState>

export interface Alert {
  key: string
  signal: Signal
  reading: GapReading
}

const memoryKey = (r: GapReading, kind: SignalKind) => `${r.quote.mint}:${kind}`

/**
 * Decide which signals become alerts. `distancePct` tells, for each kind, how far the reading is
 * from its threshold (positive = past it). Returns the alerts to send and the next memory.
 */
export function nextAlerts(
  readings: GapReading[],
  memory: AlertMemory,
  now: Date,
  t: Thresholds = DEFAULT_THRESHOLDS,
): { alerts: Alert[]; memory: AlertMemory } {
  const next: AlertMemory = { ...memory }
  const alerts: Alert[] = []
  for (const r of readings) {
    const signals = classify(r, t)
    for (const kind of ['risk', 'buy-in'] as SignalKind[]) {
      const key = memoryKey(r, kind)
      const prev = next[key] ?? { latched: false }
      const s = signals.find((x) => x.kind === kind)
      if (s) {
        const cooled = prev.lastFiredAt === undefined || now.getTime() - prev.lastFiredAt >= COOLDOWN_MS
        if (!prev.latched && cooled) {
          alerts.push({ key, signal: s, reading: r })
          next[key] = { latched: true, lastFiredAt: now.getTime() }
        }
        continue
      }
      if (!prev.latched) continue
      // Not signalling now: re-arm only once it is clearly back inside the threshold.
      const d = distancePct(r, kind, t)
      if (d !== null && d <= -HYSTERESIS_PCT) next[key] = { ...prev, latched: false }
    }
  }
  return { alerts, memory: next }
}

/** Percentage points past (positive) or inside (negative) the threshold for `kind`. */
export function distancePct(r: GapReading, kind: SignalKind, t: Thresholds = DEFAULT_THRESHOLDS): number | null {
  if (r.state !== 'ok' || r.gap === null || r.quote.priceUsd === null) return null
  if (kind === 'risk') return Math.abs(r.gap * 100) - t.riskPct
  return ((bandCeilingUsd(t.band, r.fairTokenUsd) - r.quote.priceUsd) / r.fairTokenUsd) * 100
}
