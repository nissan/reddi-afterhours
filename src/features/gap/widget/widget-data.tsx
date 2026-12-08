'use no memo'

import { requestWidgetUpdate, type WidgetTaskHandler } from 'react-native-android-widget'

import { cachedQuotes } from '@/features/gap/data-access/use-quotes'
import { SAMPLE_QUOTES, type QuotesPayload } from '@/features/gap/quotes'
import { GapWidget } from '@/features/gap/widget/gap-widget'
import { widestGaps } from '@/features/gap/widest'

export const WIDGET_NAME = 'GapWatchWidest'

function render(board: QuotesPayload | null) {
  return <GapWidget summary={board ? widestGaps(board, new Date(), 4) : null} />
}

export async function refreshWidget(board: QuotesPayload) {
  await requestWidgetUpdate({ widgetName: WIDGET_NAME, renderWidget: () => render(board) })
}

export const widgetTaskHandler: WidgetTaskHandler = async ({ widgetAction, renderWidget }) => {
  if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return
  // Same cache the board writes, so the widget never calls the network itself.
  // Before the first live load this is the labelled sample, as on the board.
  renderWidget(render(cachedQuotes() ?? SAMPLE_QUOTES))
}
