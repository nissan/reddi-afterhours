import { useMemo, type ReactNode } from 'react'

import { wrapperRowOf } from '@/features/gap/catalog/board-catalog'
import type { DataModel, WrapperStock } from '@/features/gap/catalog/contract'
import type { GapReading, Signal, Thresholds } from '@/features/gap/gap-engine'
import { CatalogWrapperRow } from '@/features/gap/ui/catalog/catalog-renderer'

/**
 * One wrapper card on the board, drawn from shared-catalog data (#64): the reading becomes a
 * WrapperRow with cited observations, and the catalog's native renderer draws it.
 */
export function GapUiWrapperRow({
  reading,
  signals,
  thresholds,
  footer,
}: {
  reading: GapReading
  signals: Signal[]
  thresholds: Thresholds
  /** Held tag and Act / Reduce, when they apply. */
  footer?: ReactNode
}) {
  const { model, row, stock } = useMemo(() => {
    const q = reading.quote
    // The share this row is measured against, recovered from the reading (one token = sharesPerToken shares).
    const shareUsd = reading.fairTokenUsd / q.sharesPerToken
    const board = {
      id: q.symbol,
      ticker: q.symbol,
      name: q.symbol,
      reference: { priceUsd: shareUsd, at: reading.reference.at.toISOString() },
    }
    const model: DataModel = { observations: {}, wrappers: {} }
    const row = wrapperRowOf(model, board, { reading, signals }, { scannedAt: reading.reference.at, origin: 'live' })
    const stock: WrapperStock = {
      ticker: board.ticker,
      name: board.name,
      thresholds: {
        riskPct: thresholds.riskPct,
        bandPct: thresholds.band.kind === 'pct-below' ? thresholds.band.pct : 0,
      },
      rows: [row],
    }
    return { model, row, stock }
  }, [reading, signals, thresholds])

  return <CatalogWrapperRow footer={footer} model={model} row={row} stock={stock} />
}
