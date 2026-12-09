import { Text, View } from 'react-native'
import { cn } from 'heroui-native/utils'

import { ISSUERS } from '@/features/gap/gap-engine'
import { shortName, toneOf, type Hero } from '@/features/gap/board-view'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'

import { fmtGap, usd } from '@/features/gap/ui/gap-format'
import { Glow, RollingNumber } from '@/features/gap/ui/gap-ui-motion'
import { TokenMark, TONE_TEXT } from '@/features/gap/ui/gap-ui-parts'

/** "Widest gap now": the one number a judge should see first. */
export function GapUiHero({
  hero,
}: {
  hero: Hero<{ name: string; ticker: string; reference: { priceUsd: number } }> | null
}) {
  if (!hero) {
    return (
      <View className="rounded-3xl border border-neutral-200 bg-neutral-50 p-5 dark:border-line dark:bg-panel">
        <Text className="text-xs font-bold uppercase tracking-widest text-neutral-500 dark:text-dim">
          Widest gap now
        </Text>
        <Text className="mt-2 text-lg font-semibold text-neutral-900 dark:text-ink">
          No liquid wrapper is quoted yet.
        </Text>
      </View>
    )
  }
  const { stock, row } = hero
  const tone = toneOf(row.reading, row.signals)
  const above = (row.reading.gap ?? 0) > 0
  return (
    <View className="overflow-hidden rounded-3xl border border-neutral-200 bg-neutral-50 p-5 dark:border-line dark:bg-panel">
      <View
        className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-violet-200 dark:bg-sol-purple"
        style={{ opacity: 0.18 }}
      />
      <View
        className="absolute -bottom-16 -right-6 h-32 w-32 rounded-full bg-emerald-200 dark:bg-sol-green"
        style={{ opacity: 0.12 }}
      />
      <Glow
        active={tone === 'risk'}
        className="absolute inset-0 rounded-3xl border-2 border-red-500 dark:border-risk"
      />
      <Text className="text-xs font-bold uppercase tracking-widest text-neutral-500 dark:text-dim">Widest gap now</Text>
      <Animated.View
        className="mt-3 flex-row items-center gap-3"
        entering={FadeIn.duration(260)}
        exiting={FadeOut.duration(160)}
        key={`${row.reading.quote.mint}:token`}
      >
        <TokenMark
          image={row.reading.quote.image}
          issuer={row.reading.quote.issuer}
          issuerImage={row.reading.quote.issuerImage}
          size={44}
        />
        <View className="flex-1">
          <Text className="text-lg font-bold text-neutral-900 dark:text-ink">{row.reading.quote.symbol}</Text>
          <Text className="text-xs text-neutral-500 dark:text-dim">{ISSUERS[row.reading.quote.issuer].name}</Text>
        </View>
      </Animated.View>
      {/* Keyed by wrapper (siblings need distinct keys): numbers roll only while the hero stays on the same token, and snap when it changes. */}
      <RollingNumber
        key={`${row.reading.quote.mint}:gap`}
        className={cn('mt-3 text-5xl font-black tabular-nums', TONE_TEXT[tone])}
        format={fmtGap}
        value={row.reading.gap}
      />
      <Text className="text-sm text-neutral-600 dark:text-dim">
        {above ? 'over' : 'under'} {shortName(stock.name)}&apos;s{' '}
        <RollingNumber
          format={(v) => usd(v ?? 0)}
          key={`${row.reading.quote.mint}:price`}
          value={stock.reference.priceUsd}
        />
        {row.reading.reference.label === 'last-close' ? ' last close' : ' share price'}
      </Text>
    </View>
  )
}
