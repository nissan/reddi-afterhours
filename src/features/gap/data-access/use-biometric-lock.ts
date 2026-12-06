import * as LocalAuthentication from 'expo-local-authentication'
import { useCallback, useState } from 'react'

import { gapStorage } from '@/features/gap/data-access/gap-storage'

const KEY = 'biometric-lock:v1'

/**
 * SC-007-02: with the lock on, the first change on the alerts screen asks for fingerprint or face.
 * One unlock covers the rest of that visit. A phone with no enrolled biometrics falls back to the
 * device PIN, which the OS offers inside the same prompt.
 */
export function useBiometricLock() {
  const [enabled, setEnabledState] = useState(() => gapStorage.getBoolean(KEY) ?? false)
  const [unlocked, setUnlocked] = useState(false)

  const authenticate = useCallback(async (promptMessage: string) => {
    const res = await LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel: 'Cancel' })
    return res.success
  }, [])

  /** Runs `change` only once the user has passed the lock (or immediately when it is off). */
  const guard = useCallback(
    async (change: () => void) => {
      if (!enabled || unlocked) return change()
      if (await authenticate('Unlock to change your alerts')) {
        setUnlocked(true)
        change()
      }
    },
    [authenticate, enabled, unlocked],
  )

  const setEnabled = useCallback(
    async (next: boolean) => {
      if (next) {
        const ready = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync())
        if (!ready || !(await authenticate('Turn on the alerts lock'))) return false
      } else if (!unlocked && !(await authenticate('Turn off the alerts lock'))) {
        return false
      }
      gapStorage.set(KEY, next)
      setEnabledState(next)
      setUnlocked(true)
      return true
    },
    [authenticate, unlocked],
  )

  return { enabled, guard, setEnabled }
}
