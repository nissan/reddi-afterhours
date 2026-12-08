import * as Haptics from 'expo-haptics'
import { router } from 'expo-router'
import { Text, View } from 'react-native'
import { cn } from 'heroui-native/utils'

import { actGate, type ActSide } from '@/features/gap/act'
import type { GapReading, Signal, Thresholds } from '@/features/gap/gap-engine'
import { fmtTokens } from '@/features/gap/holdings'
import { Squish } from '@/features/gap/ui/gap-ui-motion'

/** Held tag plus Act / Reduce under a wrapper row on the board (issues #15 and #16). */
export function GapUiActRow({
  reading,
  signals,
  thresholds,
  heldTokens,
  live,
}: {
  reading: GapReading
  signals: Signal[]
  thresholds: Thresholds
  heldTokens: number
  live: boolean
}) {
  const sides: ActSide[] = []
  if (signals.some((s) => s.kind === 'buy-in')) sides.push('buy')
  if (heldTokens > 0) sides.push('reduce')
  if (!sides.length) return null

  return (
    <View className="flex-row flex-wrap items-center gap-2">
      {heldTokens > 0 ? (
        <Text className="overflow-hidden rounded-full bg-violet-100 px-2.5 py-1 text-xs font-bold text-violet-900 dark:bg-violet-950 dark:text-violet-200">
          Held · {fmtTokens(heldTokens)}
        </Text>
      ) : null}
      {sides.map((side) => {
        const gate = live
          ? actGate(reading, thresholds, side, heldTokens)
          : { ok: false as const, reason: 'sample board' }
        const label = side === 'buy' ? 'Act' : 'Reduce'
        return (
          <Squish
            accessibilityHint={gate.ok ? 'Opens a Jupiter quote you sign in your wallet' : gate.reason}
            accessibilityRole="button"
            className={cn(
              'rounded-full px-4 py-1.5',
              side === 'buy' ? 'bg-emerald-600 dark:bg-sol-green' : 'bg-neutral-900 dark:bg-panel-2',
              { 'opacity-40': !gate.ok },
            )}
            disabled={!gate.ok}
            key={side}
            onPress={() => {
              void Haptics.selectionAsync()
              router.push({ pathname: '/act', params: { mint: reading.quote.mint, side } })
            }}
          >
            <Text className={cn('text-sm font-bold', side === 'buy' ? 'text-white dark:text-night' : 'text-white')}>
              {gate.ok ? label : `${label} · ${gate.reason}`}
            </Text>
          </Squish>
        )
      })}
    </View>
  )
}
