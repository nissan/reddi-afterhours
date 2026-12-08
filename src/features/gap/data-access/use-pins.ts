import { useStore } from '@nanostores/react'
import { atom } from 'nanostores'

import { gapStorage } from '@/features/gap/data-access/gap-storage'
import { parsePins, togglePin } from '@/features/gap/pins'

const KEY = 'pins:v1'

/** One store, so the board star, the alert check and the save button see the same pins. */
export const $pins = atom<string[]>(parsePins(gapStorage.getString(KEY)))

export function setPins(next: string[]) {
  gapStorage.set(KEY, JSON.stringify(next))
  $pins.set(next)
}

export function usePins() {
  const pins = useStore($pins)
  return { pins, toggle: (id: string) => setPins(togglePin($pins.get(), id)) }
}
