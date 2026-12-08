// Summarise an exported scan window (issue #12) as Markdown, using the app's own gap engine.
//   node --experimental-strip-types --no-warnings scripts/capture/summarise.mjs fixtures/live/<file>.json
// Prints: per-wrapper gaps through the window, whether CoinGecko's share price moved outside the
// regular session, each issuer's redemption/quoted state, and, when the window spans a regular open,
// the #14 outcomes plus a Sunday-evening vs Monday-open direction check against a coin flip.
import { readFileSync } from 'node:fs'
import { ISSUERS, newYorkParts, readGap, sessionAt } from '../../src/features/gap/gap-engine.ts'
import { outcomesForOpen } from '../../src/features/gap/history.ts'
import { referenceOf } from '../../src/features/gap/quotes.ts'

const file = process.argv[2]
if (!file) {
  console.error('usage: summarise.mjs <scans.json>')
  process.exit(2)
}
const scans = JSON.parse(readFileSync(file, 'utf8'))
  .map((s) => ({ at: new Date(s.at), payload: s.payload }))
  .sort((a, b) => a.at - b.at)
if (!scans.length) {
  console.log(`No scans in ${file}.`)
  process.exit(0)
}
const pct = (x) => (x === null || x === undefined ? '—' : `${x >= 0 ? '+' : ''}${(x * 100).toFixed(2)}%`)
const ny = (t) => {
  const p = newYorkParts(t)
  return `${p.weekday} ${p.date} ${String(Math.floor(p.minutes / 60)).padStart(2, '0')}:${String(p.minutes % 60).padStart(2, '0')} ET`
}
const first = scans[0].at
const last = scans.at(-1).at
const sessions = [...new Set(scans.map((s) => sessionAt(s.at).session))]
const out = []
out.push(`## Capture ${file.split('/').pop()}`, '')
out.push(`- Window: ${first.toISOString()} to ${last.toISOString()} (${ny(first)} to ${ny(last)})`)
out.push(`- Scans: ${scans.length}; sessions: ${sessions.join(', ')}`)
out.push(`- Data provided by CoinGecko (board payloads as served by /quotes).`, '')

// Did the underlying move outside the regular session?
out.push('### Share price (CoinGecko /derivatives/underlyings)', '')
out.push('| Stock | First | Last | Distinct prices outside regular hours | Moved outside regular hours |')
out.push('|---|---|---|---|---|')
const stockIds = [...new Set(scans.flatMap((s) => s.payload.stocks.map((x) => x.id)))]
for (const id of stockIds) {
  const refs = scans.map((s) => ({ s, st: s.payload.stocks.find((x) => x.id === id) })).filter((x) => x.st)
  const off = refs.filter(({ s }) => sessionAt(s.at).session !== 'regular').map(({ st }) => st.reference.priceUsd)
  const distinct = new Set(off).size
  out.push(
    `| ${id} | $${refs[0].st.reference.priceUsd} | $${refs.at(-1).st.reference.priceUsd} | ${distinct} | ${distinct > 1 ? 'yes' : off.length ? 'no' : 'n/a'} |`,
  )
}
out.push('')

// Per-wrapper gaps.
out.push('### Wrapper gaps', '')
out.push('| Stock | Wrapper | Issuer | Priced scans | First | Last | Min | Max | Redemption / quoted at last scan |')
out.push('|---|---|---|---|---|---|---|---|---|')
const rows = new Map()
for (const s of scans) {
  for (const st of s.payload.stocks) {
    const ref = referenceOf(st)
    for (const w of st.wrappers) {
      const r = readGap(w, ref, s.at)
      const key = w.mint
      const row = rows.get(key) ?? { stock: st.id, symbol: w.symbol, issuer: w.issuer, gaps: [], last: r }
      if (r.state === 'ok' && r.gap !== null) row.gaps.push(r.gap)
      row.last = r
      rows.set(key, row)
    }
  }
}
for (const r of rows.values()) {
  const g = r.gaps
  const quoted = ISSUERS[r.issuer].quoted(r.last.session) ? 'quoted' : 'not quoted'
  out.push(
    `| ${r.stock} | ${r.symbol} | ${ISSUERS[r.issuer].name} | ${g.length} | ${pct(g[0])} | ${pct(g.at(-1))} | ${pct(g.length ? Math.min(...g) : null)} | ${pct(g.length ? Math.max(...g) : null)} | ${r.last.redemption} / ${quoted} (${r.last.state}) |`,
  )
}
out.push('')

// Regular opens inside the window: the #14 outcomes and the weekend direction check.
const dates = [...new Set(scans.map((s) => newYorkParts(s.at).date))]
for (const d of dates) {
  const outcomes = outcomesForOpen(scans, d)
  if (!outcomes.length) continue
  out.push(`### Open ${d}: outcomes 30 minutes after 09:30 ET`, '')
  out.push('| Wrapper | Session of peak | Peak gap | Gap at open + 30 min | Closed | Moved more |')
  out.push('|---|---|---|---|---|---|')
  for (const o of outcomes) {
    out.push(
      `| ${o.symbol} (${o.issuer}) | ${o.session} | ${o.peakGapPct.toFixed(2)}% | ${o.openGapPct.toFixed(2)}% | ${o.closed ? 'yes' : 'no'} | ${o.mover} |`,
    )
  }
  out.push('')
  // Sunday evening (18:00 ET or later) gap sign vs the share's move from Friday's close to the open.
  const sunday = scans.filter((s) => {
    const p = newYorkParts(s.at)
    return p.weekday === 'Sun' && p.minutes >= 18 * 60 && s.at < new Date(`${d}T23:59:00Z`)
  })
  const openScan = scans.find((s) => sessionAt(s.at).session === 'regular' && newYorkParts(s.at).date === d)
  const friday = [...scans]
    .reverse()
    .find((s) => s.at < (sunday[0]?.at ?? first) && sessionAt(s.at).session === 'regular')
  if (sunday.length && openScan && friday) {
    const sun = sunday.at(-1)
    let agree = 0
    let n = 0
    for (const st of sun.payload.stocks) {
      const ref = referenceOf(st)
      const fri = friday.payload.stocks.find((x) => x.id === st.id)?.reference.priceUsd
      const open = openScan.payload.stocks.find((x) => x.id === st.id)?.reference.priceUsd
      if (!fri || !open) continue
      for (const w of st.wrappers) {
        const r = readGap(w, ref, sun.at)
        if (r.state !== 'ok' || r.gap === null || Math.abs(r.gap) < 0.0025) continue
        n++
        if (Math.sign(r.gap) === Math.sign(open - fri)) agree++
      }
    }
    out.push(
      `Sunday-evening gap direction (${ny(sun.at)}) vs the share's move from Friday's close to Monday's open: ${agree} of ${n} wrappers with a gap of 0.25% or more pointed the right way. A coin flip gets half; Bitquery found weekend token moves predict the open about as well as a guess. A small sample, not a finding.`,
      '',
    )
  }
}
console.log(out.join('\n'))
