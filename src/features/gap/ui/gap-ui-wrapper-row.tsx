import type { ReactNode } from 'react'
import { Text, View } from 'react-native'
import { cn } from 'heroui-native/utils'

import { ISSUERS, type GapReading, type Signal, type Thresholds } from '@/features/gap/gap-engine'
import { toneOf } from '@/features/gap/board-view'
import { compactUsd, fmtGap, gapPct, REDEMPTION_LABEL, signalLabel, usd } from '@/features/gap/ui/gap-format'
import { ChangeFlash, Glow, RollingNumber } from '@/features/gap/ui/gap-ui-motion'
import { GapBar, TokenMark, TONE_BORDER, TONE_TEXT } from '@/features/gap/ui/gap-ui-parts'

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
  const issuer = ISSUERS[reading.quote.issuer]
  const tone = toneOf(reading, signals)

  return (
    <View
      accessibilityLabel={`${issuer.name} ${reading.quote.symbol}, gap ${gapPct(reading)}`}
      className={cn('gap-3 rounded-2xl border bg-white p-4 dark:bg-panel', TONE_BORDER[tone])}
    >
      <ChangeFlash value={reading.gap} />
      <Glow
        active={tone === 'risk'}
        className="absolute -inset-px rounded-2xl border-2 border-red-500 dark:border-risk"
      />
      <View className="flex-row items-center gap-3">
        <TokenMark image={reading.quote.image} issuer={reading.quote.issuer} issuerImage={reading.quote.issuerImage} />
        <View className="flex-1">
          <Text className="text-base font-semibold text-neutral-900 dark:text-ink">{issuer.name}</Text>
          <Text className="text-xs text-neutral-500 dark:text-dim">
            {reading.quote.symbol} · {usd(reading.quote.priceUsd)} · pool {compactUsd(reading.quote.reserveUsd)}
          </Text>
        </View>
        <RollingNumber
          className={cn('text-2xl font-black tabular-nums', TONE_TEXT[tone])}
          format={fmtGap}
          value={reading.gap}
        />
      </View>

      {reading.gap !== null ? <GapBar gap={reading.gap} thresholds={thresholds} tone={tone} /> : null}

      {signals.map((s) => (
        <Text
          key={`${s.kind}-${s.reason ?? ''}`}
          className={cn('text-sm font-semibold', TONE_TEXT[s.kind === 'risk' ? 'risk' : 'band'])}
        >
          {signalLabel(s)}
        </Text>
      ))}
      <Text className="text-xs text-neutral-500 dark:text-dim">
        {REDEMPTION_LABEL[reading.redemption]} · {issuer.redeemers}
      </Text>
      {footer}
    </View>
  )
}
