import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fastScanDue, tierFor } from './tier.ts'

const now = new Date('2026-12-08T22:30:00Z')
const ago = (s: number) => new Date(now.getTime() - s * 1000)

describe('scan tiers (UC-008)', () => {
  it('SC-008-01: a Genesis holder gets the 1-minute tier', () => {
    assert.equal(tierFor(true), 'genesis')
    assert.equal(tierFor(false), 'standard')
    assert.equal(fastScanDue(1, ago(58), now), true)
  })

  it('the fast scan spends nothing when no Genesis holder is watching', () => {
    assert.equal(fastScanDue(0, ago(600), now), false)
  })

  it('the fast scan skips a board that is still fresh', () => {
    assert.equal(fastScanDue(3, ago(20), now), false)
    assert.equal(fastScanDue(3, null, now), true)
  })
})
