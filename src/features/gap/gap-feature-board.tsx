import { useMemo, useState } from 'react'
import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native'

import { classify, readGap, sessionAt } from '@/features/gap/gap-engine'
import { referenceOf } from '@/features/gap/quotes'
import { useQuotes } from '@/features/gap/data-access/use-quotes'
import { useLocalAlerts } from '@/features/gap/data-access/use-local-alerts'
import { useThresholds } from '@/features/gap/data-access/use-thresholds'
import { ago, SESSION_LABEL, usd } from '@/features/gap/ui/gap-format'
import { GapUiWrapperRow } from '@/features/gap/ui/gap-ui-wrapper-row'

export function GapFeatureBoard() {
  const quotes = useQuotes()
  const { thresholds } = useThresholds()
  useLocalAlerts(quotes.isPlaceholderData ? undefined : quotes.data)
  const [now, setNow] = useState(() => new Date())
  const data = quotes.data
  // For the bundled sample, read it as of its capture time so its session label is truthful.
  const at = useMemo(() => (data?.origin === 'sample' ? new Date(data.generatedAt) : now), [data, now])
  const { session, holiday } = sessionAt(at)

  const stocks = useMemo(
    () =>
      (data?.stocks ?? []).map((stock) => {
        const ref = referenceOf(stock)
        const rows = stock.wrappers.map((w) => {
          const reading = readGap(w, ref, at)
          return { reading, signals: classify(reading, thresholds) }
        })
        // Widest real gaps first; rows without a usable price go last.
        rows.sort((a, b) => Math.abs(b.reading.gap ?? -1) - Math.abs(a.reading.gap ?? -1))
        return { stock, rows }
      }),
    [data, at, thresholds],
  )

  return (
    <ScrollView
      className="flex-1 bg-white dark:bg-black"
      contentContainerClassName="gap-5 px-4 py-3"
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl
          refreshing={quotes.isFetching && !quotes.isPlaceholderData}
          onRefresh={() => {
            setNow(new Date())
            void quotes.refetch()
          }}
        />
      }
    >
      <View className="flex-row flex-wrap items-center gap-2">
        <Text className="rounded-full bg-neutral-900 px-3 py-1 text-xs font-semibold text-white dark:bg-white dark:text-black">
          {holiday ?? SESSION_LABEL[session]}
        </Text>
        {data ? (
          <Text className="text-xs text-neutral-500">
            {data.origin === 'sample' ? 'Sample capture · ' : 'Scanned '}
            {data.origin === 'sample' ? new Date(data.generatedAt).toUTCString() : ago(new Date(data.generatedAt), now)}
          </Text>
        ) : null}
      </View>
      {quotes.isError ? (
        <Text className="text-sm text-amber-600">Could not refresh. Showing the last board you loaded.</Text>
      ) : null}

      {stocks.map(({ stock, rows }) => (
        <View key={stock.id} className="gap-3">
          <View className="flex-row items-baseline justify-between">
            <Text className="text-2xl font-semibold text-neutral-900 dark:text-white">
              {stock.name} <Text className="text-base text-neutral-500">{stock.ticker}</Text>
            </Text>
            <View className="items-end">
              <Text className="text-base font-semibold tabular-nums text-neutral-900 dark:text-white">
                {usd(stock.reference.priceUsd)}
              </Text>
              <Text className="text-xs text-neutral-500">reference share price</Text>
            </View>
          </View>
          {rows.map(({ reading, signals }) => (
            <GapUiWrapperRow key={reading.quote.mint} reading={reading} signals={signals} />
          ))}
        </View>
      ))}

      <Pressable accessibilityRole="link" onPress={() => void Linking.openURL('https://www.coingecko.com')}>
        <Text className="text-center text-xs text-neutral-500 underline">Data provided by CoinGecko</Text>
      </Pressable>
    </ScrollView>
  )
}
