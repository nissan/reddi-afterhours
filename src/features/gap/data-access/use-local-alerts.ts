import * as Haptics from 'expo-haptics'
import * as Notifications from 'expo-notifications'
import * as QuickActions from 'expo-quick-actions'
import { router } from 'expo-router'
import { useEffect } from 'react'

import {
  handleAlertResponse,
  pauseAllAlerts,
  runAlertCheck,
  setupLocalAlerts,
} from '@/features/gap/data-access/local-alerts'
import type { QuotesPayload } from '@/features/gap/quotes'
import { refreshWidget } from '@/features/gap/widget/widget-data'

type Shortcut = QuickActions.Action & { id: 'widest' | 'pause' }

const SHORTCUTS: Shortcut[] = [
  // No icon: the iOS built-in names render as blank circles on Android; the app icon is used instead.
  { id: 'widest', title: 'Widest gap now' },
  { id: 'pause', title: 'Pause alerts 1h' },
]

function onShortcut(action: QuickActions.Action) {
  if (action.id === 'pause') {
    pauseAllAlerts()
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
  }
  router.replace('/')
}

/** Alerts, widget and long-press shortcuts: set up once, then re-check every fresh board. */
export function useLocalAlerts(board: QuotesPayload | undefined) {
  useEffect(() => {
    void setupLocalAlerts()
    void QuickActions.setItems(SHORTCUTS)
    if (QuickActions.initial) onShortcut(QuickActions.initial)
    const shortcut = QuickActions.addListener(onShortcut)
    const sub = Notifications.addNotificationResponseReceivedListener(handleAlertResponse)
    return () => {
      sub.remove()
      shortcut.remove()
    }
  }, [])

  useEffect(() => {
    if (!board) return
    // Severity haptic while the app is open: a heavy tap when a new alert fires.
    void runAlertCheck(board).then((n) => {
      if (n > 0) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)
    })
    void refreshWidget(board)
  }, [board])
}
