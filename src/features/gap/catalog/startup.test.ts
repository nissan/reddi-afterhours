import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { describe, it } from 'node:test'

/**
 * Expo Router loads every route file at start-up. The catalog's validator pulls in zod, which froze
 * the first launch of v0.1.6 on a slow emulator; it must load only when a screen asks for it, through
 * a dynamic import(). This walks the static imports from every route and fails if zod is reachable.
 */
const EXT = ['', '.ts', '.tsx', '/index.ts', '/index.tsx']

function file(spec: string, from: string): string | null {
  const base = spec.startsWith('@/')
    ? resolve('src', spec.slice(2))
    : spec.startsWith('.')
      ? resolve(dirname(from), spec)
      : null
  if (!base) return null
  for (const e of EXT) if (existsSync(base + e) && statSync(base + e).isFile()) return base + e
  return null
}

/** Value imports only: `import type` / `export type` are erased, dynamic import() is lazy. */
function staticImports(src: string): string[] {
  const out: string[] = []
  const re = /(?:^|\n)\s*(?:import|export)\s+(type\s+)?(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]/g
  for (const m of src.matchAll(re)) if (!m[1]) out.push(m[2])
  return out
}

function routes(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? routes(p) : /\.tsx?$/.test(f) ? [resolve(p)] : []
  })
}

describe('app start-up stays light (#64, #65)', () => {
  it('no route statically reaches zod', () => {
    const seen = new Map<string, string>()
    const queue = routes('src/app').map((r) => [r, r] as const)
    while (queue.length) {
      const [f, via] = queue.shift()!
      if (seen.has(f)) continue
      seen.set(f, via)
      for (const spec of staticImports(readFileSync(f, 'utf8'))) {
        assert.ok(spec !== 'zod' && !spec.startsWith('zod/'), `zod reached at start-up: ${f} (from route ${via})`)
        const next = file(spec, f)
        if (next) queue.push([next, via])
      }
    }
    assert.ok(
      [...seen.keys()].some((f) => f.endsWith('gap-ui-wrapper-row.tsx')),
      'walk reached the board',
    )
    assert.ok(
      [...seen.keys()].some((f) => f.endsWith('dd-types.ts')),
      'walk reached the card screen',
    )
  })
})
