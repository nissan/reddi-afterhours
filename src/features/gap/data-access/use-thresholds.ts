import { useStore } from '@nanostores/react'
import { atom } from 'nanostores'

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

/** One store so the board re-reads its signals the moment a threshold changes. */
export const $thresholds = atom<Thresholds>(load())

export function setThresholds(next: Thresholds) {
  gapStorage.set(KEY, JSON.stringify(next))
  $thresholds.set(next)
}

export function useThresholds() {
  return { thresholds: useStore($thresholds), update: setThresholds }
}
