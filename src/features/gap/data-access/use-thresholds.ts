import { useCallback, useState } from 'react'

import { DEFAULT_THRESHOLDS, type Thresholds } from '@/features/gap/gap-engine'
import { gapStorage } from '@/features/gap/data-access/gap-storage'

const KEY = 'thresholds:v1'

function load(): Thresholds {
  const raw = gapStorage.getString(KEY)
  if (!raw) return DEFAULT_THRESHOLDS
  try {
    return { ...DEFAULT_THRESHOLDS, ...(JSON.parse(raw) as Partial<Thresholds>) }
  } catch {
    return DEFAULT_THRESHOLDS
  }
}

export function useThresholds() {
  const [thresholds, setState] = useState<Thresholds>(load)
  const update = useCallback((next: Thresholds) => {
    gapStorage.set(KEY, JSON.stringify(next))
    setState(next)
  }, [])
  return { thresholds, update }
}
