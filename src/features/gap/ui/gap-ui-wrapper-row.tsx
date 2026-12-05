import { Text, View } from 'react-native'
import { cn } from 'heroui-native/utils'

import { ISSUERS, type GapReading, type Signal } from '@/features/gap/gap-engine'
import { compactUsd, gapPct, REDEMPTION_LABEL, signalLabel, STATE_LABEL, usd } from '@/features/gap/ui/gap-format'

export function GapUiWrapperRow({ reading, signals }: { reading: GapReading; signals: Signal[] }) {
  const issuer = ISSUERS[reading.quote.issuer]
  const risk = signals.some((s) => s.kind === 'risk')
  const buy = signals.some((s) => s.kind === 'buy-in')
  const muted = reading.state !== 'ok'

  return (
    <View
      accessibilityLabel={`${issuer.name} ${reading.quote.symbol}, gap ${gapPct(reading)}`}
      className={cn('gap-2 rounded-2xl border p-4', {
        'border-red-500 bg-red-50 dark:bg-red-950': risk,
        'border-emerald-500 bg-emerald-50 dark:bg-emerald-950': buy && !risk,
        'border-neutral-200 dark:border-neutral-800': !risk && !buy,
      })}
    >
      <View className="flex-row items-baseline justify-between">
        <View className="flex-1 pr-2">
          <Text className="text-base font-semibold text-neutral-900 dark:text-white">{issuer.name}</Text>
          <Text className="text-xs text-neutral-500">
            {reading.quote.symbol} · pool {compactUsd(reading.quote.reserveUsd)}
          </Text>
        </View>
        <View className="items-end">
          <Text
            className={cn('text-2xl font-bold tabular-nums', {
              'text-neutral-400': muted,
              'text-red-600 dark:text-red-400': !muted && (reading.gap ?? 0) > 0,
              'text-emerald-600 dark:text-emerald-400': !muted && (reading.gap ?? 0) <= 0,
            })}
          >
            {gapPct(reading)}
          </Text>
          <Text className="text-xs tabular-nums text-neutral-500">{usd(reading.quote.priceUsd)}</Text>
        </View>
      </View>

      {reading.state !== 'ok' ? (
        <Text className="text-sm font-medium text-neutral-500">{STATE_LABEL[reading.state]}</Text>
      ) : null}
      {signals.map((s) => (
        <Text
          key={`${s.kind}-${s.reason ?? ''}`}
          className={cn(
            'text-sm font-semibold',
            s.kind === 'risk' ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400',
          )}
        >
          {signalLabel(s)}
        </Text>
      ))}
      <Text className="text-xs text-neutral-500">
        {REDEMPTION_LABEL[reading.redemption]} · {issuer.redeemers}
      </Text>
    </View>
  )
}
