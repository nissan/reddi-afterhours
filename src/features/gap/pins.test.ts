import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_PINS, parsePins, togglePin } from './pins.ts'

describe('pins (issue #47)', () => {
  it('existing installs start with the original three pinned', () => {
    assert.deepEqual(parsePins(undefined), [...DEFAULT_PINS])
    assert.deepEqual(parsePins('not json'), [...DEFAULT_PINS])
    assert.deepEqual(parsePins('{"a":1}'), [...DEFAULT_PINS])
  })
  it('keeps an empty choice and drops junk and duplicates', () => {
    assert.deepEqual(parsePins('[]'), [])
    assert.deepEqual(parsePins('["tesla","tesla","Bad Id",3,"meta-platforms"]'), ['tesla', 'meta-platforms'])
  })
  it('toggles', () => {
    assert.deepEqual(togglePin(['tesla'], 'nvidia'), ['tesla', 'nvidia'])
    assert.deepEqual(togglePin(['tesla', 'nvidia'], 'tesla'), ['nvidia'])
  })
})
