// GapWatch backend (issue #4): CoinGecko proxy and scanner. Deno, Supabase Edge Functions.
// The CoinGecko key exists only here, as a function secret; the APK never sees it.
import postgres from 'npm:postgres@3.4.5'
import { hasGenesisToken, jsonRpc } from '../_shared/genesis.ts'
import { fastScanDue, tierFor, type Tier } from '../_shared/tier.ts'
import {
  OUTCOME_DELAY_MS,
  outcomesForOpen,
  regularOpenAt,
  type GapHistory,
  type GapOutcome,
} from '../_shared/history.ts'
import { lastCloseBefore, newYorkParts, THIN_POOL_USD } from '../_shared/gap-engine.ts'
import {
  BACKFILL_SOURCE,
  backfillCells,
  closedOutcomes,
  openWindows,
  type BackfillOutcome,
  type Candle,
} from '../_shared/backfill.ts'
import type { QuotesPayload } from '../_shared/quotes.ts'
import { verifySignIn, type SignedSession } from '../_shared/siws.ts'

import {
  discoverUniverse,
  mintStateFromParsed,
  scanBudget,
  scanQuotes,
  type CoinGeckoGet,
  type GapAnomaly,
  type MintReader,
  type UniverseEntry,
} from '../_shared/scan.ts'

const env = (k: string) => Deno.env.get(k) ?? ''
const sql = postgres(env('SUPABASE_DB_URL'), { prepare: false, max: 1 })

const CG_PRO = env('COINGECKO_PLAN') !== 'demo'
const CG_BASE = CG_PRO ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3'
const CG_HEADER = CG_PRO ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'
const RPC = env('SOLANA_RPC_URL') || 'https://api.mainnet-beta.solana.com'
const UNIVERSE_TTL_MS = 24 * 60 * 60 * 1000
const DISCOVERY_RETRY_MS = 60 * 60 * 1000

const cg: CoinGeckoGet = async (path, params) => {
  const url = `${CG_BASE}${path}?${new URLSearchParams(params)}`
  const res = await fetch(url, { headers: { accept: 'application/json', [CG_HEADER]: env('COINGECKO_API_KEY') } })
  // Never echo the URL or headers: the error names only the path and status.
  if (!res.ok) throw new Error(`CoinGecko ${path} ${res.status}`)
  return res.json()
}

const readMints: MintReader = async (mints) => {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getMultipleAccounts',
      params: [mints, { encoding: 'jsonParsed' }],
    }),
  })
  if (!res.ok) throw new Error(`Solana RPC ${res.status}`)
  const body = (await res.json()) as { result?: { value?: unknown[] } }
  const out: Record<string, ReturnType<typeof mintStateFromParsed>> = {}
  ;(body.result?.value ?? []).forEach((acct, i) => {
    if (acct) out[mints[i]] = mintStateFromParsed(acct)
  })
  return out
}

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...extra } })

/** Cached universe rows are { v: 2, entries, warnings }. The older bare array (the fixed three stocks) is stale. */
const UNIVERSE_VERSION = 2

async function cachedUniverse(): Promise<{ entries: UniverseEntry[]; updatedAt: Date } | null> {
  const [row] = await sql`select payload, updated_at from gapwatch.universe where id = 1`
  if (!row) return null
  if (Array.isArray(row.payload)) return { entries: row.payload, updatedAt: new Date(0) }
  if (row.payload?.v !== UNIVERSE_VERSION || !Array.isArray(row.payload.entries)) return null
  return { entries: row.payload.entries, updatedAt: new Date(row.updated_at) }
}

async function storeUniverse(entries: UniverseEntry[], warnings: string[], ageMs = 0) {
  const payload = { v: UNIVERSE_VERSION, entries, warnings }
  const ageSecs = ageMs / 1000
  await sql`insert into gapwatch.universe (id, payload, updated_at)
            values (1, ${sql.json(payload as never)}, now() - ${ageSecs}::float8 * interval '1 second')
            on conflict (id) do update set payload = excluded.payload, updated_at = excluded.updated_at`
}

/** After a failed discovery keep the last universe and try again in an hour, not on every scan (~60 calls a try). */
function keepForAnHour(entries: UniverseEntry[], warnings: string[]) {
  return storeUniverse(entries, warnings, UNIVERSE_TTL_MS - DISCOVERY_RETRY_MS)
}

async function universe(): Promise<{ entries: UniverseEntry[]; calls: number; warnings: string[] }> {
  const cached = await cachedUniverse()
  if (cached && Date.now() - cached.updatedAt.getTime() < UNIVERSE_TTL_MS)
    return { entries: cached.entries, calls: 0, warnings: [] }
  let calls = 0
  try {
    const d = await discoverUniverse((path, params) => {
      calls++
      return cg(path, params)
    })
    // An empty discovery is more likely an upstream fault than a market with no stocks: keep the last one.
    if (d.entries.length === 0 && cached) {
      const warnings = ['discovery found no stocks; kept the last universe', ...d.warnings]
      await keepForAnHour(cached.entries, warnings)
      return { entries: cached.entries, calls, warnings }
    }
    await storeUniverse(d.entries, d.warnings)
    return { entries: d.entries, calls, warnings: d.warnings }
  } catch (e) {
    if (!cached) throw e
    const warnings = [`discovery failed, kept the last universe: ${e instanceof Error ? e.message : 'error'}`]
    await keepForAnHour(cached.entries, warnings)
    return { entries: cached.entries, calls, warnings }
  }
}

async function scan(): Promise<Response> {
  const u = await universe()
  const r = await scanQuotes(cg, readMints, u.entries, new Date())
  const calls = r.calls + u.calls
  const mints = u.entries.reduce((n, e) => n + e.wrappers.length, 0)
  const warnings = [...u.warnings, ...r.warnings]
  if (r.calls > scanBudget(mints)) warnings.push(`scan used ${r.calls} calls, budget ${scanBudget(mints)}`)
  await sql.begin(async (tx) => {
    await tx`insert into gapwatch.board (id, payload, scanned_at) values (1, ${tx.json(r.quotes as never)}, ${r.quotes.generatedAt})
             on conflict (id) do update set payload = excluded.payload, scanned_at = excluded.scanned_at`
    await tx`insert into gapwatch.scans (scanned_at, payload, warnings, coingecko_calls)
             values (${r.quotes.generatedAt}, ${tx.json(r.quotes as never)}, ${tx.json(warnings as never)}, ${calls})`
  })
  // The anomaly log is a record, not the board: a failure here (say, before its migration) never blocks a scan.
  for (const a of r.anomalies) {
    try {
      await sql`insert into gapwatch.gap_anomalies (scanned_at, mint, stock_id, anomaly)
                values (${a.scannedAt}, ${a.mint}, ${a.stockId}, ${sql.json(a as never)})`
    } catch (e) {
      warnings.push(`anomaly log failed: ${e instanceof Error ? e.message : 'error'}`)
      break
    }
  }
  return json({
    ok: true,
    stocks: r.quotes.stocks.length,
    warnings,
    coingeckoCalls: calls,
    anomalies: r.anomalies.length,
    scanCalls: r.calls,
    scanBudget: scanBudget(mints),
  })
}

// Mainnet, read-only: the Genesis Token lives on mainnet even when the judge's wallet flow is devnet.
const mainnetRpc = jsonRpc(env('SOLANA_MAINNET_RPC_URL') || 'https://api.mainnet-beta.solana.com')

/** Never blocks a save: a failed lookup keeps the standard tier and says so. */
async function tierOf(wallet: string): Promise<{ tier: Tier; tierCheck: 'ok' | 'failed' }> {
  try {
    return { tier: tierFor(await hasGenesisToken(mainnetRpc, wallet)), tierCheck: 'ok' }
  } catch {
    return { tier: 'standard', tierCheck: 'failed' }
  }
}

/** Called every minute by the fast cron; scans only for Genesis watchers and a stale board. */
async function fastScan(): Promise<Response> {
  const [{ n }] = await sql`select count(*)::int as n from gapwatch.watchlists where tier = 'genesis'`
  const [row] = await sql`select scanned_at from gapwatch.board where id = 1`
  if (!fastScanDue(n, row ? new Date(row.scanned_at) : null, new Date())) return json({ ok: true, skipped: true })
  return await scan()
}

// ---- Similar-gap history (#14) ----

/** History served with /quotes: the newest outcomes (about 12 wrappers a trading day), kept small for the app. */
const HISTORY_LIMIT = 500

/** Record outcomes for one New York date's open. Idempotent; returns how many wrappers it recorded. */
async function recordOpen(nyDate: string, now: Date): Promise<{ date: string; recorded: number; skipped?: string }> {
  const openAt = regularOpenAt(nyDate)
  if (!openAt) return { date: nyDate, recorded: 0, skipped: 'not a trading day' }
  const due = new Date(openAt.getTime() + OUTCOME_DELAY_MS + 5 * 60_000)
  if (now < due) return { date: nyDate, recorded: 0, skipped: 'outcome time not reached' }
  // Only the closed period (plus one regular scan to anchor it) and the outcome window are read.
  const from = new Date(lastCloseBefore(new Date(openAt.getTime() - 60_000)).getTime() - 10 * 60_000)
  const to = new Date(openAt.getTime() + OUTCOME_DELAY_MS + 15 * 60_000)
  const rows = await sql`select scanned_at, payload from gapwatch.scans
                         where scanned_at >= ${from} and scanned_at <= ${to} order by scanned_at`
  const outcomes = outcomesForOpen(
    rows.map((r) => ({ at: new Date(r.scanned_at), payload: r.payload as QuotesPayload })),
    nyDate,
  )
  await sql.begin(async (tx) => {
    // Our own record only: backfilled rows (#83) carry a source and stay.
    await tx`delete from gapwatch.gap_outcomes where open_date = ${nyDate} and outcome->>'source' is null`
    for (const o of outcomes) {
      await tx`insert into gapwatch.gap_outcomes (mint, open_date, outcome) values (${o.mint}, ${nyDate}, ${tx.json(o as never)})`
    }
  })
  return { date: nyDate, recorded: outcomes.length }
}

/** POST /outcomes (cron): today's open, or ?from=YYYY-MM-DD to backfill every date up to today. */
async function outcomes(req: Request): Promise<Response> {
  const now = new Date()
  const today = newYorkParts(now).date
  const from = new URL(req.url).searchParams.get('from')
  if (from !== null && !/^\d{4}-\d{2}-\d{2}$/.test(from)) return json({ error: 'from must be YYYY-MM-DD' }, 400)
  const dates: string[] = []
  for (let d = new Date(`${from ?? today}T12:00:00Z`); dates.length < 60; d = new Date(d.getTime() + 86_400_000)) {
    const iso = d.toISOString().slice(0, 10)
    if (iso > today) break
    dates.push(iso)
  }
  const results = []
  for (const d of dates) results.push(await recordOpen(d, now))
  return json({ ok: true, results })
}

async function history(): Promise<GapHistory | undefined> {
  const [first] = await sql`select scanned_at from gapwatch.scans order by scanned_at asc limit 1`
  if (!first) return undefined
  const rows = await sql`select outcome from gapwatch.gap_outcomes where outcome->>'source' is null
                         order by open_date desc limit ${HISTORY_LIMIT}`
  const backfilled = await backfillSummary().catch(() => undefined)
  return {
    since: new Date(first.scanned_at).toISOString(),
    outcomes: rows.map((r) => r.outcome as GapOutcome),
    ...(backfilled?.weekend ? { weekendBackfill: backfilled.weekend } : {}),
    ...(backfilled?.overnight ? { overnightBackfill: backfilled.overnight } : {}),
  }
}

// ---- Closed-market backfill from CoinGecko token history (#83 weekends, #86 overnight) ----

/** Counts change only when the backfill runs, so an isolate keeps them for a while. */
const BACKFILL_TTL_MS = 10 * 60 * 1000
type Backfilled = { weekend?: GapHistory['weekendBackfill']; overnight?: GapHistory['overnightBackfill'] }
let backfillCache: { at: number; value: Backfilled } | null = null

async function backfillSummary(): Promise<Backfilled> {
  if (backfillCache && Date.now() - backfillCache.at < BACKFILL_TTL_MS) return backfillCache.value
  const rows = await sql`select open_date, outcome->>'issuer' as issuer, (outcome->>'peakGapPct')::float8 as peak,
                                outcome->>'mover' as mover, coalesce(outcome->>'session', 'weekend') as session
                         from gapwatch.gap_outcomes where outcome->>'source' = ${BACKFILL_SOURCE}`
  const summarise = (session: string) => {
    const mine = rows.filter((r) => r.session === session)
    if (!mine.length) return undefined
    const dates = mine
      .map((r) => String(r.open_date instanceof Date ? r.open_date.toISOString() : r.open_date).slice(0, 10))
      .sort()
    return {
      source: BACKFILL_SOURCE,
      from: dates[0],
      to: dates[dates.length - 1],
      cells: backfillCells(
        mine.map((r) => ({
          issuer: r.issuer,
          peakGapPct: Number(r.peak),
          mover: r.mover === 'share' ? ('share' as const) : ('token' as const),
        })),
      ),
    }
  }
  const value: Backfilled = { weekend: summarise('weekend'), overnight: summarise('overnight') }
  backfillCache = { at: Date.now(), value }
  return value
}

/** The engine's holiday calendar starts in 2026, so the backfill never reaches further back. */
const BACKFILL_EARLIEST = '2026-01-05'
const BACKFILL_MAX_WEEKS = 40
const CANDLES_PER_CALL = 1000
const BACKFILL_CONCURRENCY = 4

async function hourlyCandles(mint: string, fromS: number, toS: number): Promise<{ candles: Candle[]; calls: number }> {
  const candles: Candle[] = []
  let before = toS
  let calls = 0
  while (before > fromS && calls < 10) {
    const body = (await cg(`/onchain/networks/solana/tokens/${mint}/ohlcv/hour`, {
      aggregate: '1',
      limit: String(CANDLES_PER_CALL),
      before_timestamp: String(before),
      currency: 'usd',
      // A quiet hour carries the last price instead of leaving a hole at the last close.
      include_empty_intervals: 'true',
    })) as { data?: { attributes?: { ohlcv_list?: Candle[] } } }
    calls++
    const list = body.data?.attributes?.ohlcv_list ?? []
    if (!list.length) break
    candles.push(...list)
    const oldest = Math.min(...list.map((c) => c[0]))
    if (list.length < CANDLES_PER_CALL || oldest >= before) break
    before = oldest - 1
  }
  return { candles, calls }
}

/**
 * POST /outcomes/backfill?weeks=12[&stock=tesla] (cron secret). Rebuilds the backfilled weekend and
 * overnight outcomes for every priced wrapper on the board, for opens before our own record began.
 */
async function backfill(req: Request): Promise<Response> {
  const params = new URL(req.url).searchParams
  const weeks = Number(params.get('weeks') ?? '12')
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > BACKFILL_MAX_WEEKS) {
    return json({ error: `weeks must be 1 to ${BACKFILL_MAX_WEEKS}` }, 400)
  }
  const stock = params.get('stock')
  const [board] = await sql`select payload from gapwatch.board where id = 1`
  const [first] = await sql`select scanned_at from gapwatch.scans order by scanned_at asc limit 1`
  if (!board || !first) return json({ error: 'no scan yet' }, 503)
  // Stop the day before our own record starts, so the two never overlap.
  const until = newYorkParts(new Date(new Date(first.scanned_at).getTime() - 86_400_000)).date
  let from = newYorkParts(new Date(new Date(first.scanned_at).getTime() - weeks * 7 * 86_400_000)).date
  if (from < BACKFILL_EARLIEST) from = BACKFILL_EARLIEST
  const windows = openWindows(from, until)
  if (!windows.length) return json({ ok: true, from, until, opens: 0, results: [] })
  const fromS = Math.floor(windows[0].lastClose.getTime() / 1000) - 7200
  const toS = Math.floor(windows[windows.length - 1].openAt.getTime() / 1000) + 7200

  const payload = board.payload as QuotesPayload
  const targets = payload.stocks
    .filter((s) => !stock || s.id === stock)
    .flatMap((s) =>
      s.wrappers
        .filter((w) => w.priceUsd !== null && w.reserveUsd !== null && w.reserveUsd >= THIN_POOL_USD)
        .map((w) => ({ mint: w.mint, stockId: s.id, issuer: w.issuer, symbol: w.symbol })),
    )
  const results: {
    mint: string
    symbol: string
    recorded: number
    weekend: number
    overnight: number
    calls: number
    error?: string
  }[] = []
  const queue = [...targets]
  async function worker() {
    for (let t = queue.shift(); t; t = queue.shift()) {
      try {
        const { candles, calls } = await hourlyCandles(t.mint, fromS, toS)
        const outcomes: BackfillOutcome[] = closedOutcomes(candles, t, windows)
        await sql.begin(async (tx) => {
          await tx`delete from gapwatch.gap_outcomes where mint = ${t.mint} and outcome->>'source' = ${BACKFILL_SOURCE}
                   and open_date >= ${from} and open_date <= ${until}`
          for (const o of outcomes) {
            await tx`insert into gapwatch.gap_outcomes (mint, open_date, outcome) values (${o.mint}, ${o.openDate}, ${tx.json(o as never)})
                     on conflict do nothing`
          }
        })
        const weekend = outcomes.filter((o) => o.session === 'weekend').length
        results.push({
          mint: t.mint,
          symbol: t.symbol,
          recorded: outcomes.length,
          weekend,
          overnight: outcomes.length - weekend,
          calls,
        })
      } catch (e) {
        results.push({
          mint: t.mint,
          symbol: t.symbol,
          recorded: 0,
          weekend: 0,
          overnight: 0,
          calls: 0,
          error: e instanceof Error ? e.message : 'error',
        })
      }
    }
  }
  await Promise.all(Array.from({ length: BACKFILL_CONCURRENCY }, worker))
  backfillCache = null
  return json({
    ok: true,
    source: BACKFILL_SOURCE,
    from,
    until,
    opens: windows.length,
    weekend: results.reduce((n, r) => n + r.weekend, 0),
    overnight: results.reduce((n, r) => n + r.overnight, 0),
    wrappers: targets.length,
    recorded: results.reduce((n, r) => n + r.recorded, 0),
    calls: results.reduce((n, r) => n + r.calls, 0),
    results,
  })
}

// ---- Implausible prices (#80) ----

const ANOMALY_LIMIT = 1000

/**
 * GET /anomalies?from=YYYY-MM-DD: implausible prices held off the board, newest first, with a
 * per-wrapper summary (scans seen, first and last seen, widest gap). Public market data only.
 */
async function anomalies(req: Request): Promise<Response> {
  const from = new URL(req.url).searchParams.get('from') ?? '2026-12-01'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return json({ error: 'from must be YYYY-MM-DD' }, 400)
  const rows = await sql`select anomaly from gapwatch.gap_anomalies where scanned_at >= ${from}::date
                         order by scanned_at desc limit ${ANOMALY_LIMIT}`
  const list = rows.map((r) => r.anomaly as GapAnomaly)
  const byMint = new Map<
    string,
    {
      mint: string
      symbol: string
      stockId: string
      scans: number
      firstSeen: string
      lastSeen: string
      widestGapPct: number
    }
  >()
  for (const a of list) {
    const m = byMint.get(a.mint)
    if (!m) {
      byMint.set(a.mint, {
        mint: a.mint,
        symbol: a.symbol,
        stockId: a.stockId,
        scans: 1,
        firstSeen: a.scannedAt,
        lastSeen: a.scannedAt,
        widestGapPct: a.gapPct,
      })
      continue
    }
    m.scans++
    if (a.scannedAt < m.firstSeen) m.firstSeen = a.scannedAt
    if (a.scannedAt > m.lastSeen) m.lastSeen = a.scannedAt
    if (Math.abs(a.gapPct) > Math.abs(m.widestGapPct)) m.widestGapPct = a.gapPct
  }
  return json({ from, truncated: list.length === ANOMALY_LIMIT, summary: [...byMint.values()], anomalies: list }, 200, {
    'cache-control': 'public, max-age=60',
  })
}

const MAX_WATCHED = 50

/**
 * Thresholds and stocks from the app, bounded so a bad client cannot store nonsense. Stocks must be
 * on the current universe; the first three are always accepted so a save never fails mid-discovery.
 */
function cleanWatchlist(body: { thresholds?: Record<string, unknown>; stocks?: unknown }, known: Set<string>) {
  const t = body.thresholds ?? {}
  const n = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : null)
  const riskPct = n(t.riskPct, 0.5, 50)
  const spikePct = n(t.spikePct, 2, 100)
  const band = t.band as { kind?: string; pct?: unknown; maxUsd?: unknown } | undefined
  const cleanBand =
    band?.kind === 'pct-below' && n(band.pct, 0, 50) !== null
      ? { kind: 'pct-below', pct: band.pct }
      : band?.kind === 'usd' && n(band.maxUsd, 0.01, 1e7) !== null
        ? { kind: 'usd', maxUsd: band.maxUsd }
        : null
  const stocks = Array.isArray(body.stocks)
    ? [...new Set(body.stocks.filter((x): x is string => typeof x === 'string' && known.has(x)))].slice(0, MAX_WATCHED)
    : []
  if (riskPct === null || spikePct === null || !cleanBand || stocks.length === 0) return null
  return { thresholds: { riskPct, spikePct, band: cleanBand }, stocks: stocks as string[] }
}

async function saveWatchlist(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => null)) as {
    session?: SignedSession
    thresholds?: Record<string, unknown>
    stocks?: unknown
  } | null
  if (!body?.session) return json({ error: 'sign-in required' }, 401)
  const v = await verifySignIn(body.session, { domain: 'reddi-afterhours', now: new Date(), maxAgeMs: 5 * 60_000 })
  if (!v.ok) return json({ error: `sign-in rejected: ${v.reason}` }, 401)
  const known = new Set([
    'tesla',
    'nvidia',
    'apple',
    ...((await cachedUniverse())?.entries ?? []).map((e) => e.stock.id),
  ])
  const w = cleanWatchlist(body, known)
  if (!w) return json({ error: 'invalid thresholds or stocks' }, 400)
  const t = await tierOf(v.address)
  await sql`insert into gapwatch.watchlists (wallet, thresholds, stocks, tier, updated_at)
            values (${v.address}, ${sql.json(w.thresholds as never)}, ${w.stocks}, ${t.tier}, now())
            on conflict (wallet) do update set thresholds = excluded.thresholds, stocks = excluded.stocks,
              tier = excluded.tier, updated_at = now()`
  return json({ ok: true, wallet: v.address, ...w, ...t })
}

// ---- Due-diligence card (#65): token due diligence composed by Reddi-REDD's agent ----
// Server to server, so the APK holds no keys. The phone validates the reply itself before drawing it.
const REDD_ORIGIN = env('REDD_ORIGIN').replace(/\/+$/, '')
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const REDD_MAX_BYTES = 256 * 1024

/** Only wrapper mints on the current board, so the card can't be pointed at arbitrary tokens. */
async function onBoard(mint: string): Promise<boolean> {
  const [row] = await sql`select payload from gapwatch.board where id = 1`
  const payload = row?.payload as QuotesPayload | undefined
  return !!payload?.stocks.some((s) => s.wrappers.some((w) => w.mint === mint))
}

async function redd(path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(`${REDD_ORIGIN}${path}`, {
    ...init,
    headers: { accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}) },
    signal: AbortSignal.timeout(15_000),
  })
  const text = await res.text()
  if (text.length > REDD_MAX_BYTES) return json({ error: 'reply too large' }, 502)
  // Pass through only the statuses the app understands; the body is validated on the device.
  const status = [200, 202, 404, 409, 422].includes(res.status) ? res.status : 502
  return new Response(status === 502 ? JSON.stringify({ error: 'upstream failure' }) : text, {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })
}

async function ddCard(req: Request, route: string): Promise<Response> {
  if (!REDD_ORIGIN) return json({ error: 'dd_off' }, 503)
  const url = new URL(req.url)
  const mint = (
    url.searchParams.get('mint') ??
    (
      await req
        .clone()
        .json()
        .catch(() => ({}))
    ).mint ??
    ''
  ).trim()
  if (!MINT.test(mint)) return json({ error: 'not a Solana mint' }, 400)
  if (!(await onBoard(mint))) return json({ error: 'not a wrapper on the board' }, 404)
  if (req.method === 'GET' && route === '/dd-card') return await redd(`/api/a2ui/card?mint=${mint}`)
  if (req.method === 'GET' && route === '/dd-quote') return await redd(`/api/quote?mode=live&mint=${mint}`)
  // A new brief spends Reddi-REDD's (devnet) budget: off unless the owner turns it on.
  if (req.method === 'POST' && route === '/dd-run') {
    if (env('DD_PAID_RUNS') !== 'on') return json({ error: 'paid_runs_off' }, 403)
    const max = Number(env('DD_MAX_USDC') || '0.01')
    return await redd('/api/brief', {
      method: 'POST',
      body: JSON.stringify({ mint, mode: 'live', max_usdc: max, wait_seconds: 0 }),
    })
  }
  return json({ error: 'not found' }, 404)
}

Deno.serve(async (req) => {
  const route = new URL(req.url).pathname.replace(/^.*\/gapwatch/, '') || '/'
  try {
    if (req.method === 'GET' && route === '/quotes') {
      const [row] = await sql`select payload from gapwatch.board where id = 1`
      if (!row) return json({ error: 'no scan yet' }, 503)
      // History is an extra: a failure to read it never blocks the board.
      const past = await history().catch(() => undefined)
      return json(past ? { ...row.payload, history: past } : row.payload, 200, {
        'cache-control': 'public, max-age=60',
      })
    }
    if (req.method === 'POST' && route === '/scan') {
      const secret = env('CRON_SECRET')
      if (!secret || req.headers.get('x-gapwatch-cron') !== secret) return json({ error: 'forbidden' }, 403)
      return new URL(req.url).searchParams.get('fast') === '1' ? await fastScan() : await scan()
    }
    if (req.method === 'POST' && route === '/outcomes/backfill') {
      const secret = env('CRON_SECRET')
      if (!secret || req.headers.get('x-gapwatch-cron') !== secret) return json({ error: 'forbidden' }, 403)
      return await backfill(req)
    }
    if (req.method === 'POST' && route === '/outcomes') {
      const secret = env('CRON_SECRET')
      if (!secret || req.headers.get('x-gapwatch-cron') !== secret) return json({ error: 'forbidden' }, 403)
      return await outcomes(req)
    }
    if (req.method === 'GET' && route === '/anomalies') return await anomalies(req)
    if (req.method === 'POST' && route === '/watchlist') return await saveWatchlist(req)
    if (route === '/dd-card' || route === '/dd-quote' || route === '/dd-run') return await ddCard(req, route)
    return json({ error: 'not found' }, 404)
  } catch (e) {
    console.error('gapwatch', route, e instanceof Error ? e.message : 'error')
    return json({ error: 'upstream failure' }, 502)
  }
})
