// Copy the dependency-free gap modules into the Supabase function bundle, or check they match.
import { copyFileSync, readFileSync } from 'node:fs'

const files = ['gap-engine.ts', 'quotes.ts', 'scan.ts', 'siws.ts', 'tier.ts', 'genesis.ts', 'history.ts', 'backfill.ts']
const check = process.argv.includes('--check')
let stale = []
for (const f of files) {
  const src = `src/features/gap/${f}`
  const dst = `supabase/functions/_shared/${f}`
  if (check) {
    let same = false
    try {
      same = readFileSync(src, 'utf8') === readFileSync(dst, 'utf8')
    } catch {}
    if (!same) stale.push(dst)
  } else copyFileSync(src, dst)
}
if (stale.length) {
  console.error(`Out of date: ${stale.join(', ')}. Run npm run sync:shared.`)
  process.exit(1)
}
console.log(check ? 'Shared gap modules match.' : 'Copied shared gap modules.')
