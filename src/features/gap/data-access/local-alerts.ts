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
import { refreshWidget } from '@/features/gap/widget/widget-data'

export const SCAN_TASK = 'gapwatch-scan'
const CATEGORY = 'gap-alert'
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
  const plan = planNotifications(board, $thresholds.get(), memory, snoozes, now, $pins.get())
  gapStorage.set(MEMORY_KEY, JSON.stringify(plan.memory))
  for (const n of plan.notifications) {
    await Notifications.scheduleNotificationAsync({
      identifier: n.id,
      content: {
        title: n.title,
        body: n.body,
        data: { stockId: n.stockId },
        categoryIdentifier: CATEGORY,
        priority: n.channel === 'risk' ? Notifications.AndroidNotificationPriority.MAX : undefined,
      },
      trigger: Platform.OS === 'android' ? { channelId: n.channel } : null,
    })
  }
  return plan.notifications.length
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

/** Channels, actions, permission and the background task. Idempotent; call once at launch. */
export async function setupLocalAlerts(): Promise<boolean> {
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
  const { granted } = await Notifications.requestPermissionsAsync()
  const status = await BackgroundTask.getStatusAsync()
  if (status === BackgroundTask.BackgroundTaskStatus.Available) {
    await BackgroundTask.registerTaskAsync(SCAN_TASK, { minimumInterval: 15 })
  }
  return granted
}

export function handleAlertResponse(response: Notifications.NotificationResponse) {
  const stockId = (response.notification.request.content.data as { stockId?: string } | undefined)?.stockId
  switch (response.actionIdentifier) {
    case 'snooze':
      if (stockId)
        gapStorage.set(SNOOZE_KEY, JSON.stringify(snooze(read<Snoozes>(SNOOZE_KEY, {}), stockId, new Date())))
      void Notifications.dismissNotificationAsync(response.notification.request.identifier)
      return
    case 'adjust':
      router.push('/alerts')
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
