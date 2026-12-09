/**
 * The native renderer for the GapWatch part of the shared catalog (#64). Each catalog component maps
 * to a React Native component that draws exactly what the board drew before: same Uniwind classes,
 * same motion. Surfaces are validated before anything is drawn; an invalid one draws nothing.
 */
import type { ReactNode } from 'react'
import { Text, View } from 'react-native'
import { cn } from 'heroui-native/utils'

import {
  check,
  figureValue,
  gapValue,
  resolve,
  type Component,
  type DataModel,
  type Surface,
  type WrapperRow,
  type WrapperStock,
} from '@/features/gap/catalog/contract'
import type { Thresholds } from '@/features/gap/gap-engine'
import { compactUsd, fmtGap, usd } from '@/features/gap/ui/gap-format'
import { ChangeFlash, Glow, RollingNumber } from '@/features/gap/ui/gap-ui-motion'
import { GapBar, TokenMark, TONE_BORDER, TONE_TEXT } from '@/features/gap/ui/gap-ui-parts'

/** The board's thresholds as the gauge needs them; barGeometry reads only the risk and band widths. */
export function gaugeThresholds(stock: Pick<WrapperStock, 'thresholds'>): Thresholds {
  return {
    riskPct: stock.thresholds.riskPct,
    band: { kind: 'pct-below', pct: stock.thresholds.bandPct },
    spikePct: 0,
  }
}

/** GapGauge: the gap bar for one wrapper row. Geometry is derived here, never carried in data. */
export function CatalogGapGauge({ model, row, stock }: { model: DataModel; row: WrapperRow; stock: WrapperStock }) {
  const gap = gapValue(model, row.gap)
  return gap === null ? null : <GapBar gap={gap} thresholds={gaugeThresholds(stock)} tone={row.tone} />
}

/** One WrapperComparisonTable row: issuer, token, price, pool, gap, gauge, signals, redemption. */
export function CatalogWrapperRow({
  model,
  row,
  stock,
  footer,
}: {
  model: DataModel
  row: WrapperRow
  stock: WrapperStock
  /** App-specific actions (held tag, Act / Reduce); never part of catalog data. */
  footer?: ReactNode
}) {
  const gap = gapValue(model, row.gap)
  const price = figureValue(model, row.price)
  const pool = figureValue(model, row.pool)

  return (
    <View
      accessibilityLabel={`${row.issuerName} ${row.symbol}, gap ${fmtGap(gap)}`}
      className={cn('gap-3 rounded-2xl border bg-white p-4 dark:bg-panel', TONE_BORDER[row.tone])}
    >
      <ChangeFlash value={gap} />
      <Glow
        active={row.tone === 'risk'}
        className="absolute -inset-px rounded-2xl border-2 border-red-500 dark:border-risk"
      />
      <View className="flex-row items-center gap-3">
        <TokenMark image={row.tokenImage} issuer={row.issuer} issuerImage={row.issuerImage} />
        <View className="flex-1">
          <Text className="text-base font-semibold text-neutral-900 dark:text-ink">{row.issuerName}</Text>
          <Text className="text-xs text-neutral-500 dark:text-dim">
            {row.symbol} · {usd(price)} · pool {compactUsd(pool)}
          </Text>
        </View>
        <RollingNumber
          className={cn('text-2xl font-black tabular-nums', TONE_TEXT[row.tone])}
          format={fmtGap}
          value={gap}
        />
      </View>

      <CatalogGapGauge model={model} row={row} stock={stock} />

      {row.signals.map((s) => (
        <Text
          key={`${s.kind}-${s.label}`}
          className={cn('text-sm font-semibold', TONE_TEXT[s.kind === 'risk' ? 'risk' : 'band'])}
        >
          {s.label}
        </Text>
      ))}
      <Text className="text-xs text-neutral-500 dark:text-dim">
        {row.redemptionLabel} · {row.redeemers}
      </Text>
      {footer}
    </View>
  )
}

/** App-specific content under a row (held tag, Act / Reduce), by stock ticker and row. */
export type RowFooters = (ticker: string, row: WrapperRow) => ReactNode

/** The catalog components GapWatch draws natively. A surface naming any other draws nothing. */
const NATIVE = new Set(['Column', 'WrapperComparisonTable', 'GapGauge', 'TokenMark'])

function renderNode(surface: Surface, id: string, footers: RowFooters | undefined): ReactNode {
  const c = surface.components.find((x) => x.id === id)
  if (!c) return null
  const model = surface.dataModel
  switch (c.component) {
    case 'Column':
      return (
        <View className="gap-3" key={c.id}>
          {c.children.map((child) => renderNode(surface, child, footers))}
        </View>
      )
    case 'WrapperComparisonTable': {
      const stock = resolve(model, c.stock['@path']) as WrapperStock
      return (
        <View className="gap-3" key={c.id}>
          {stock.rows
            .filter((r) => r.gap)
            .map((r) => (
              <CatalogWrapperRow
                footer={footers?.(stock.ticker, r)}
                key={`${r.issuer}:${r.symbol}`}
                model={model}
                row={r}
                stock={stock}
              />
            ))}
        </View>
      )
    }
    case 'GapGauge': {
      const ticker = c.row['@path'].split('/')[2]
      const stock = resolve(model, `/wrappers/${ticker}`) as WrapperStock
      const row = resolve(model, c.row['@path']) as WrapperRow
      return <CatalogGapGauge key={c.id} model={model} row={row} stock={stock} />
    }
    case 'TokenMark':
      return <TokenMark image={c.tokenImage} issuer={c.issuer} issuerImage={c.issuerImage} key={c.id} />
    default:
      return null
  }
}

/** True when this surface passes the catalog's checks and uses only components GapWatch draws. */
export function drawable(surface: Surface): boolean {
  return surface.components.every((c: Component) => NATIVE.has(c.component)) && check(surface).length === 0
}

/** Draw a validated catalog surface, or nothing when it fails validation. */
export function CatalogSurface({ surface, footers }: { surface: Surface; footers?: RowFooters }) {
  if (!drawable(surface)) return null
  return <>{renderNode(surface, 'root', footers)}</>
}
