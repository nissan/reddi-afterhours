// Vendor the shared catalog (@redditech/reddi-ui, nissan/reddi-ui) into src/vendor/reddi-ui, or check
// the vendored copy (#64, SC-021-03). GapWatch never imports Reddi-REDD code: it carries this copy.
//   node scripts/sync-catalog.mjs --from ../reddi-ui          copy src/*.ts (not src/react) and pin the commit
//   node scripts/sync-catalog.mjs --check                     vendored files match the pinned manifest
//   node scripts/sync-catalog.mjs --check --from ../reddi-ui  ...and match that checkout's source
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const DST = 'src/vendor/reddi-ui'
const MANIFEST = join(DST, 'MANIFEST.json')
const args = process.argv.slice(2)
const check = args.includes('--check')
const from = args.includes('--from') ? args[args.indexOf('--from') + 1] : null
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
const tsFiles = (dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    .sort()

if (!check) {
  if (!from) throw new Error('--from <reddi-ui checkout> is required to vendor')
  const commit = execFileSync('git', ['-C', from, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  rmSync(DST, { recursive: true, force: true })
  mkdirSync(DST, { recursive: true })
  const files = {}
  for (const f of tsFiles(join(from, 'src'))) {
    copyFileSync(join(from, 'src', f), join(DST, f))
    files[f] = sha(join(DST, f))
  }
  const manifest = { source: 'https://github.com/nissan/reddi-ui', package: '@redditech/reddi-ui', commit, files }
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n')
  console.log(`Vendored ${Object.keys(files).length} catalog files from ${commit.slice(0, 7)}.`)
  process.exit(0)
}

const problems = []
const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'))
const have = tsFiles(DST)
for (const f of have) if (!(f in manifest.files)) problems.push(`${f} is not in the manifest`)
for (const [f, want] of Object.entries(manifest.files)) {
  if (!existsSync(join(DST, f))) problems.push(`${f} is missing`)
  else if (sha(join(DST, f)) !== want) problems.push(`${f} was edited locally; change it in reddi-ui and re-vendor`)
}
if (from) {
  const src = join(from, 'src')
  const theirs = tsFiles(src)
  for (const f of theirs) if (!have.includes(f)) problems.push(`${f} is new in ${from}`)
  for (const f of have)
    if (!theirs.includes(f)) problems.push(`${f} is gone from ${from}`)
    else if (sha(join(src, f)) !== sha(join(DST, f))) problems.push(`${f} differs from ${from}`)
}
if (problems.length) {
  console.error(
    `Vendored catalog out of step:\n  ${problems.join('\n  ')}\nRun npm run sync:catalog -- --from <reddi-ui>.`,
  )
  process.exit(1)
}
console.log(`Vendored catalog matches ${manifest.commit.slice(0, 7)}${from ? ` and ${from}` : ''}.`)
