import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CANCELLED, NO_WALLET, UNREACHABLE, friendlySignInError } from './wallet-errors.ts'

describe('friendlySignInError', () => {
  it('reads a declined authorization as cancelled (SC-016-02)', () => {
    assert.equal(friendlySignInError(new Error('-1/authorization request failed')), CANCELLED)
    assert.equal(friendlySignInError(new Error('-3/User declined signing')), CANCELLED)
    // Solflare 2.33.3 reject on the sign-in sheet (#45, 8 Dec)
    assert.equal(friendlySignInError(new Error('java.util.concurrent.CancellationException')), CANCELLED)
  })
  it('hides the minified class name when the wallet never connects', () => {
    assert.equal(friendlySignInError(new Error('yi: Unable to connect to websocket server')), UNREACHABLE)
  })
  it('says when no wallet is installed', () => {
    assert.equal(friendlySignInError(new Error('ERROR_WALLET_NOT_FOUND: Found no installed wallet')), NO_WALLET)
  })
  it('keeps backend reasons readable', () => {
    assert.equal(friendlySignInError(new Error('wrong domain')), 'wrong domain')
    assert.equal(friendlySignInError(new Error('Save failed: 500')), 'Save failed: 500')
  })
  it('never returns an empty line', () => {
    assert.equal(friendlySignInError(undefined), 'Sign-in failed. Please try again.')
  })
})
