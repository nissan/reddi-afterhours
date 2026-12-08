import * as Haptics from 'expo-haptics'
import { Link } from 'expo-router'
import { useState } from 'react'
import { Linking, Pressable, Text, View } from 'react-native'
import { useMMKVBoolean } from 'react-native-mmkv'

import { sendTestAlert, type TestAlertResult } from '@/features/gap/data-access/local-alerts'
import { gapStorage } from '@/features/gap/data-access/gap-storage'
import { useQuotes } from '@/features/gap/data-access/use-quotes'
import { Squish } from '@/features/gap/ui/gap-ui-motion'

const HINT_DONE_KEY = 'hint:test-alert:done:v1'

type CardResult = TestAlertResult | 'failed'

const RESULT_TEXT: Record<CardResult, string> = {
  sent: 'Sent. Check your notifications: Open, Snooze 1h and Adjust band work as on a real alert.',
  denied: 'GapWatch needs notification permission to alert you. Tap again to allow it.',
  blocked: 'Notifications are off for GapWatch. Allow them in Settings to get alerts.',
  failed: 'Could not send the test alert. Try again.',
}

/** "Send me a test alert" on the Alerts screen (issue #46, UC-017). */
export function GapUiTestAlertCard() {
  const quotes = useQuotes()
  const [, setHintDone] = useMMKVBoolean(HINT_DONE_KEY, gapStorage)
  const [result, setResult] = useState<CardResult | null>(null)
  const [busy, setBusy] = useState(false)
  const sample = quotes.data?.origin !== 'live'

  return (
    <View className="gap-2 rounded-2xl border border-neutral-200 p-4 dark:border-line dark:bg-panel">
      <Text className="text-base font-semibold text-neutral-900 dark:text-white">See an alert now</Text>
      <Text className="text-sm text-neutral-500">
        Real alerts wait for a gap past your threshold. A test alert shows the widest gap on the board right now,
        labelled as a test{sample ? ' and as sample data' : ''}. It does not change your alerts or bands.
      </Text>
      <Squish
        accessibilityRole="button"
        className="items-center rounded-2xl border border-violet-600 px-4 py-3 dark:border-sol-purple"
        disabled={busy || !quotes.data}
        onPress={async () => {
          if (!quotes.data) return
          setBusy(true)
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
          try {
            const r = await sendTestAlert(quotes.data)
            setResult(r)
            if (r === 'sent') setHintDone(true)
          } catch {
            setResult('failed')
          } finally {
            setBusy(false)
          }
        }}
      >
        <Text className="text-base font-semibold text-violet-700 dark:text-sol-purple">Send me a test alert</Text>
      </Squish>
      {result ? (
        <Text
          className={
            result === 'sent'
              ? 'text-sm text-emerald-700 dark:text-sol-green'
              : 'text-sm text-amber-600 dark:text-premium'
          }
        >
          {RESULT_TEXT[result]}
        </Text>
      ) : null}
      {result === 'blocked' ? (
        <Pressable accessibilityRole="link" onPress={() => void Linking.openSettings()}>
          <Text className="text-sm text-neutral-500 underline">Open Settings</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

/** First-run hint on the board, until a test alert is sent or the hint is dismissed. */
export function GapUiTestAlertHint() {
  const [done, setDone] = useMMKVBoolean(HINT_DONE_KEY, gapStorage)
  if (done) return null
  return (
    <View className="flex-row items-center gap-3 rounded-2xl bg-violet-100 px-4 py-3 dark:bg-violet-950">
      <Link asChild href="/alerts">
        <Pressable accessibilityRole="link" className="flex-1">
          <Text className="text-sm font-semibold text-violet-900 dark:text-violet-200">
            Quiet market? Send yourself a test alert →
          </Text>
          <Text className="text-xs text-violet-800 dark:text-violet-300">
            See the lock-screen alert and its actions without waiting for a gap.
          </Text>
        </Pressable>
      </Link>
      <Pressable accessibilityLabel="Dismiss hint" hitSlop={12} onPress={() => setDone(true)}>
        <Text className="text-lg text-violet-800 dark:text-violet-300">×</Text>
      </Pressable>
    </View>
  )
}
