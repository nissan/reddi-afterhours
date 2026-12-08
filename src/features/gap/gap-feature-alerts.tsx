import * as Haptics from 'expo-haptics'
import { Pressable, ScrollView, Switch, Text, View } from 'react-native'
import Animated, { FadeInUp, ZoomIn } from 'react-native-reanimated'
import { cn } from 'heroui-native/utils'

import { DEFAULT_THRESHOLDS, type Thresholds } from '@/features/gap/gap-engine'
import { useBiometricLock } from '@/features/gap/data-access/use-biometric-lock'
import { useSaveWatchlist } from '@/features/gap/data-access/use-save-watchlist'
import { friendlySignInError } from '@/features/gap/wallet-errors'
import { useThresholds } from '@/features/gap/data-access/use-thresholds'
import { usePins } from '@/features/gap/data-access/use-pins'
import { Squish, useShake } from '@/features/gap/ui/gap-ui-motion'
import { GapUiTestAlertCard } from '@/features/gap/ui/gap-ui-test-alert'

function Stepper({
  label,
  hint,
  value,
  step,
  min,
  max,
  onChange,
}: {
  label: string
  hint: string
  value: number
  step: number
  min: number
  max: number
  onChange: (v: number) => void
}) {
  const set = (v: number) => {
    const next = Math.min(max, Math.max(min, Math.round(v * 10) / 10))
    if (next === value) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
      return
    }
    void Haptics.selectionAsync()
    onChange(next)
  }
  return (
    <View className="gap-2 rounded-2xl border border-neutral-200 p-4 dark:border-line dark:bg-panel">
      <Text className="text-base font-semibold text-neutral-900 dark:text-white">{label}</Text>
      <Text className="text-sm text-neutral-500">{hint}</Text>
      <View className="flex-row items-center justify-between">
        <Squish
          accessibilityLabel={`Lower ${label}`}
          className="h-12 w-12 items-center justify-center rounded-full bg-neutral-100 dark:bg-panel-2"
          onPress={() => set(value - step)}
        >
          <Text className="text-2xl text-neutral-900 dark:text-white">−</Text>
        </Squish>
        <Animated.Text
          className="text-3xl font-bold tabular-nums text-neutral-900 dark:text-white"
          entering={FadeInUp.duration(180)}
          key={value}
        >
          {value.toFixed(1)}%
        </Animated.Text>
        <Squish
          accessibilityLabel={`Raise ${label}`}
          className="h-12 w-12 items-center justify-center rounded-full bg-neutral-100 dark:bg-panel-2"
          onPress={() => set(value + step)}
        >
          <Text className="text-2xl text-neutral-900 dark:text-white">+</Text>
        </Squish>
      </View>
    </View>
  )
}

export function GapFeatureAlerts() {
  const { thresholds, update } = useThresholds()
  const save = useSaveWatchlist()
  const { pins } = usePins()
  const bandPct = thresholds.band.kind === 'pct-below' ? thresholds.band.pct : 2
  const lock = useBiometricLock()
  const patch = (p: Partial<Thresholds>) => void lock.guard(() => update({ ...thresholds, ...p }))
  const shake = useShake(save.failureCount + (save.isError ? 1 : 0))

  return (
    <ScrollView className="flex-1 bg-white dark:bg-night" contentContainerClassName="gap-4 px-4 py-3">
      <Text className="text-sm text-neutral-600 dark:text-neutral-300">
        Alerts compare each Solana wrapper with the real share price. A fair-value band is your own view: it tells you
        when a token is cheaper than that, not that it will rise.
      </Text>
      <Text className="text-sm text-neutral-600 dark:text-neutral-300">
        {pins.length
          ? `Alerts cover your ${pins.length} pinned stock${pins.length === 1 ? '' : 's'}. Pin or unpin with the star on the board.`
          : 'No stocks pinned, so no alerts. Pin a stock with the star on the board.'}
      </Text>
      <GapUiTestAlertCard />
      <Stepper
        hint="Warn me when a liquid wrapper is this far from the share price, either way."
        label="Risk threshold"
        max={20}
        min={0.5}
        onChange={(riskPct) => patch({ riskPct })}
        step={0.5}
        value={thresholds.riskPct}
      />
      <Stepper
        hint="Tell me when a token trades at least this far under the share price while its market is open."
        label="Fair-value band"
        max={20}
        min={0}
        onChange={(pct) => patch({ band: { kind: 'pct-below', pct } })}
        step={0.5}
        value={bandPct}
      />
      <Text className="text-xs text-neutral-500">
        A rise of {thresholds.spikePct}% or more with a flat share price is flagged as a spike likely to revert, never
        as a buy-in.
      </Text>

      <Animated.View style={shake}>
        <Squish
          accessibilityRole="button"
          className={cn('items-center rounded-2xl bg-violet-600 px-4 py-4 dark:bg-sol-purple', {
            'opacity-60': save.isPending || pins.length === 0,
          })}
          disabled={save.isPending || pins.length === 0}
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
            save.mutate(
              { stocks: pins, thresholds },
              {
                onError: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
                onSuccess: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
              },
            )
          }}
        >
          {save.isSuccess && !save.isPending ? (
            <Animated.Text className="text-base font-semibold text-white" entering={ZoomIn.springify().damping(12)}>
              ✓ Saved
            </Animated.Text>
          ) : (
            <Text className="text-base font-semibold text-white">
              {save.isPending ? 'Waiting for your wallet…' : 'Sign in with your wallet and save'}
            </Text>
          )}
        </Squish>
      </Animated.View>
      <Text className="text-xs text-neutral-500">
        Signing in proves the alerts are yours. It is a message signature: no transaction, no fee.
      </Text>
      {save.isSuccess ? (
        <Text className="text-sm text-emerald-700 dark:text-sol-green">
          Saved for {save.data.address.slice(0, 4)}…{save.data.address.slice(-4)}
          {save.data.saved === 'device' ? ' on this phone (server not configured).' : '.'}
        </Text>
      ) : null}
      {save.data?.tier === 'genesis' ? (
        <View className="flex-row items-center gap-2 rounded-2xl bg-violet-100 px-4 py-3 dark:bg-violet-950">
          <Text className="text-base">◆</Text>
          <Text className="flex-1 text-sm font-semibold text-violet-900 dark:text-violet-200">
            Seeker Genesis holder: your board refreshes every minute.
          </Text>
        </View>
      ) : null}
      {save.isError ? <Text className="text-sm text-red-600">{friendlySignInError(save.error)}</Text> : null}
      <View className="flex-row items-center justify-between rounded-2xl border border-neutral-200 p-4 dark:border-line dark:bg-panel">
        <View className="flex-1 pr-3">
          <Text className="text-base font-semibold text-neutral-900 dark:text-white">
            Lock with fingerprint or face
          </Text>
          <Text className="text-sm text-neutral-500">Ask before anyone changes these bands on this phone.</Text>
        </View>
        <Switch
          accessibilityLabel="Lock alert changes with biometrics"
          onValueChange={(v) => void lock.setEnabled(v)}
          value={lock.enabled}
        />
      </View>
      <Pressable onPress={() => void lock.guard(() => update(DEFAULT_THRESHOLDS))}>
        <Text className="text-center text-xs text-neutral-500 underline">Reset to defaults</Text>
      </Pressable>
    </ScrollView>
  )
}
