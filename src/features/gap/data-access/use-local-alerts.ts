import * as Notifications from 'expo-notifications'
import { useEffect } from 'react'

import { handleAlertResponse, runAlertCheck, setupLocalAlerts } from '@/features/gap/data-access/local-alerts'
import type { QuotesPayload } from '@/features/gap/quotes'

/** Set up alerts once, route taps and actions, and check every fresh board while open. */
export function useLocalAlerts(board: QuotesPayload | undefined) {
  useEffect(() => {
    void setupLocalAlerts()
    const sub = Notifications.addNotificationResponseReceivedListener(handleAlertResponse)
    return () => sub.remove()
  }, [])

  useEffect(() => {
    if (board) void runAlertCheck(board)
  }, [board])
}
