/**
 * Local-notification alerts (issue #7 fallback before FCM). A background task re-reads the board
 * about every 15 minutes (Android WorkManager decides the exact time) and the foreground refresh
 * runs the same check, so alerts arrive with the app closed and no Firebase project.
 */
import * as BackgroundTask from 'expo-background-task'
import * as Notifications from 'expo-notifications'
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications'
import * as TaskManager from 'expo-task-manager'
import { router } from 'expo-router'
import { Platform } from 'react-native'

import { ALL_STOCKS, planNotifications, snooze, type Snoozes } from '@/features/gap/alert-plan'
import type { AlertMemory } from '@/features/gap/gap-engine'
import type { QuotesPayload } from '@/features/gap/quotes'
import { gapStorage } from '@/features/gap/data-access/gap-storage'
import { $pins } from '@/features/gap/data-access/use-pins'
import { $thresholds } from '@/features/gap/data-access/use-thresholds'
import { fetchQuotes } from '@/features/gap/data-access/use-quotes'
import { cachedHeld } from '@/features/gap/data-access/use-holdings'
import { refreshWidget } from '@/features/gap/widget/widget-data'
import { planTestAlert } from '@/features/gap/test-alert'

export const SCAN_TASK = 'gapwatch-scan'
const CATEGORY = 'gap-alert'
/** Alerts the user can act on from the notification: buy-ins (Act), and risk on a held wrapper (Reduce). */
const ACT_CATEGORY = { buy: 'gap-act-buy', reduce: 'gap-act-reduce' } as const
const MEMORY_KEY = 'alerts:memory:v1'
const SNOOZE_KEY = 'alerts:snoozes:v1'

function read<T>(key: string, fallback: T): T {
  const raw = gapStorage.getString(key)
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

/** Decide and post alerts for one board. Safe to call from the foreground and the task. */
export async function runAlertCheck(board: QuotesPayload, now = new Date()): Promise<number> {
  const memory = read<AlertMemory>(MEMORY_KEY, {})
  const snoozes = read<Snoozes>(SNOOZE_KEY, {})
  const plan = planNotifications(board, $thresholds.get(), memory, snoozes, now, cachedHeld(), $pins.get())
  gapStorage.set(MEMORY_KEY, JSON.stringify(plan.memory))
  for (const n of plan.notifications) {
    const side = actSide(n.channel, n.held)
    await Notifications.scheduleNotificationAsync({
      identifier: n.id,
      content: {
        title: n.title,
        body: n.body,
        data: { stockId: n.stockId, mint: n.mint, side: side ?? null },
        categoryIdentifier: side ? ACT_CATEGORY[side] : CATEGORY,
        priority: n.channel === 'risk' ? Notifications.AndroidNotificationPriority.MAX : undefined,
      },
      trigger: Platform.OS === 'android' ? { channelId: n.channel } : null,
    })
  }
  return plan.notifications.length
}

export type TestAlertResult = 'sent' | 'denied' | 'blocked'

/**
 * The "Send me a test alert" action (issue #46). Reads the board only and never writes alert
 * memory, snoozes or thresholds, so real alerts behave exactly as if it had not been sent.
 * 'blocked' means Android will not ask again and the user must allow notifications in Settings.
 */
export async function sendTestAlert(board: QuotesPayload, now = new Date()): Promise<TestAlertResult> {
  let perm = await Notifications.getPermissionsAsync()
  if (!perm.granted && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync()
  if (!perm.granted) return perm.canAskAgain ? 'denied' : 'blocked'
  await setupChannels()
  const n = planTestAlert(board, now)
  await Notifications.scheduleNotificationAsync({
    identifier: n.id,
    content: {
      title: n.title,
      body: n.body,
      data: { stockId: n.stockId, test: true },
      categoryIdentifier: CATEGORY,
      priority: Notifications.AndroidNotificationPriority.MAX,
    },
    trigger: Platform.OS === 'android' ? { channelId: n.channel } : null,
  })
  return 'sent'
}

/** Buy-in alerts offer Act; risk alerts on a held wrapper offer Reduce; the rest only open the board. */
function actSide(channel: 'risk' | 'buy-in', held: boolean): 'buy' | 'reduce' | undefined {
  if (channel === 'buy-in') return 'buy'
  return held ? 'reduce' : undefined
}

TaskManager.defineTask(SCAN_TASK, async () => {
  try {
    const board = await fetchQuotes()
    await runAlertCheck(board)
    await refreshWidget(board)
    return BackgroundTask.BackgroundTaskResult.Success
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed
  }
})

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
})

async function setupChannels() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('risk', {
      name: 'Risk gaps',
      importance: AndroidImportance.MAX,
      vibrationPattern: [0, 400, 150, 400],
      lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
    })
    await Notifications.setNotificationChannelAsync('buy-in', {
      name: 'Fair-value band',
      importance: AndroidImportance.DEFAULT,
    })
  }
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: 'open', buttonTitle: 'Open', options: { opensAppToForeground: true } },
    { identifier: 'snooze', buttonTitle: 'Snooze 1h', options: { opensAppToForeground: false } },
    { identifier: 'adjust', buttonTitle: 'Adjust band', options: { opensAppToForeground: true } },
  ])
  for (const side of ['buy', 'reduce'] as const) {
    await Notifications.setNotificationCategoryAsync(ACT_CATEGORY[side], [
      { identifier: 'act', buttonTitle: side === 'buy' ? 'Act' : 'Reduce', options: { opensAppToForeground: true } },
      { identifier: 'snooze', buttonTitle: 'Snooze 1h', options: { opensAppToForeground: false } },
      { identifier: 'adjust', buttonTitle: 'Adjust band', options: { opensAppToForeground: true } },
    ])
  }
}

/** Channels, actions, permission and the background task. Idempotent; call once at launch. */
export async function setupLocalAlerts(): Promise<boolean> {
  await setupChannels()
  const { granted } = await Notifications.requestPermissionsAsync()
  const status = await BackgroundTask.getStatusAsync()
  if (status === BackgroundTask.BackgroundTaskStatus.Available) {
    await BackgroundTask.registerTaskAsync(SCAN_TASK, { minimumInterval: 15 })
  }
  return granted
}

export function handleAlertResponse(response: Notifications.NotificationResponse) {
  const data = response.notification.request.content.data as
    { stockId?: string; mint?: string; side?: 'buy' | 'reduce' | null; test?: boolean } | undefined
  const stockId = data?.stockId
  switch (response.actionIdentifier) {
    case 'snooze':
      // Snoozing a test alert only dismisses it: it must not quiet real alerts for that stock.
      if (stockId && !data?.test)
        gapStorage.set(SNOOZE_KEY, JSON.stringify(snooze(read<Snoozes>(SNOOZE_KEY, {}), stockId, new Date())))
      void Notifications.dismissNotificationAsync(response.notification.request.identifier)
      return
    case 'adjust':
      router.push('/alerts')
      return
    case 'act':
      if (data?.mint && data.side) {
        // The Act screen re-checks the live board before it offers a quote; the alert is not dismissed.
        router.push({ pathname: '/act', params: { mint: data.mint, side: data.side } })
        return
      }
      router.push('/')
      return
    default:
      router.push('/')
  }
}

/** The Pause alerts shortcut: quiet every stock for an hour. */
export function pauseAllAlerts(now = new Date()) {
  gapStorage.set(SNOOZE_KEY, JSON.stringify(snooze(read<Snoozes>(SNOOZE_KEY, {}), ALL_STOCKS, now)))
}

export function alertsPausedUntil(now = new Date()): Date | null {
  const until = read<Snoozes>(SNOOZE_KEY, {})[ALL_STOCKS] ?? 0
  return until > now.getTime() ? new Date(until) : null
}
