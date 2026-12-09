import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'

/** Anything that would pull Reddi-REDD code or agents into the app (SC-021-02). */
const REDD = /reddi-redd|@reddi-redd\//i

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx|js|mjs)$/.test(f) ? [p] : []
  })
}

describe('no runtime dependency on Reddi-REDD (#64, SC-021-02)', () => {
  it('no dependency in package.json or the lockfile resolves to Reddi-REDD', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
    for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      for (const [name, spec] of Object.entries<string>(pkg[field] ?? {}))
        assert.ok(!REDD.test(name) && !REDD.test(spec), `${field}.${name} -> ${spec}`)
    }
    const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
    for (const [path, entry] of Object.entries<{ resolved?: string }>(lock.packages ?? {}))
      assert.ok(!REDD.test(path) && !REDD.test(entry.resolved ?? ''), path)
  })

  it('no app source imports Reddi-REDD code', () => {
    for (const f of files('src')) {
      if (f.endsWith('independence.test.ts')) continue
      const imports = readFileSync(f, 'utf8').match(/(?:from|import\()\s*['"][^'"]+['"]/g) ?? []
      for (const i of imports) assert.ok(!REDD.test(i), `${f}: ${i}`)
    }
  })
})
