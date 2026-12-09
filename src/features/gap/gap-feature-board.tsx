import * as Haptics from 'expo-haptics'
import { useEffect, useMemo, useState } from 'react'
import { Linking, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native'
import { cn } from 'heroui-native/utils'

import { classify, ISSUERS, readGap, sessionAt } from '@/features/gap/gap-engine'
import { referenceOf } from '@/features/gap/quotes'
import { useQuotes } from '@/features/gap/data-access/use-quotes'
import { useHoldings } from '@/features/gap/data-access/use-holdings'
import { useLocalAlerts } from '@/features/gap/data-access/use-local-alerts'
import { useThresholds } from '@/features/gap/data-access/use-thresholds'
import {
  heroOf,
  matchesQuery,
  sessionTone,
  shortName,
  sortByWidest,
  splitRows,
  titleSize,
  type TitleSize,
} from '@/features/gap/board-view'
import { usePins } from '@/features/gap/data-access/use-pins'
import { boardDiffers, holdBoard, snapshot, type HeldBoard } from '@/features/gap/held-order'
import { historyLine, parseHistory, summarise } from '@/features/gap/history'
import { ago, SESSION_LABEL, STATE_LABEL, usd } from '@/features/gap/ui/gap-format'
import { GapUiActRow } from '@/features/gap/ui/gap-ui-act'
import { GapUiHero } from '@/features/gap/ui/gap-ui-hero'
import { GapUiHoldings } from '@/features/gap/ui/gap-ui-holdings'
import { Stagger } from '@/features/gap/ui/gap-ui-motion'
import { GapBarLegend, LiveDot, SessionChip, StockLogo } from '@/features/gap/ui/gap-ui-parts'
import { GapUiTestAlertHint } from '@/features/gap/ui/gap-ui-test-alert'
import { GapUiWrapperRow } from '@/features/gap/ui/gap-ui-wrapper-row'

/** Literal class names per step, so Uniwind sees them at build time. */
const TITLE_CLASS: Record<TitleSize, string> = {
  lg: 'text-2xl',
  md: 'text-xl leading-tight',
  sm: 'text-lg leading-tight',
}

export function GapFeatureBoard() {
  const quotes = useQuotes()
  const { thresholds } = useThresholds()
  const holdings = useHoldings(quotes.data)
  const { pins, toggle } = usePins()
  const [query, setQuery] = useState('')
  const [pinnedOnly, setPinnedOnly] = useState(false)
  useLocalAlerts(quotes.isPlaceholderData ? undefined : quotes.data)
  const [now, setNow] = useState(() => new Date())
  // Keep "Scanned … ago" and the live dot honest between scans.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(id)
  }, [])
  const data = quotes.data
  // For the bundled sample, read it as of its capture time so its session label is truthful.
  const at = useMemo(() => (data?.origin === 'sample' ? new Date(data.generatedAt) : now), [data, now])
  const { session, holiday } = sessionAt(at)

  const stocks = useMemo(
    () =>
      sortByWidest(
        (data?.stocks ?? []).map((stock) => {
          const ref = referenceOf(stock)
          const rows = stock.wrappers.map((w) => {
            const reading = readGap(w, ref, at)
            return { reading, signals: classify(reading, thresholds) }
          })
          return { stock, rows, ...splitRows(rows) }
        }),
      ),
    [data, at, thresholds],
  )
  const hero = useMemo(() => heroOf(stocks), [stocks])
  // Hold the order while someone browses, so a scan never moves a row under their finger;
  // a pull re-sorts, and so does the switch from the bundled sample to live data.
  const [resort, setResort] = useState(0)
  const holdKey = `${resort}:${data?.origin ?? ''}`
  const [held, setHeld] = useState<HeldBoard | null>(null)
  if (stocks.length && held?.key !== holdKey) setHeld(snapshot(holdKey, stocks))
  const ordered = useMemo(() => holdBoard(stocks, held?.key === holdKey ? held : null), [stocks, held, holdKey])
  const resortable = useMemo(() => boardDiffers(stocks, ordered), [stocks, ordered])
  const shown = useMemo(
    () => ordered.filter(({ stock }) => matchesQuery(stock, query) && (!pinnedOnly || pins.includes(stock.id))),
    [ordered, query, pinnedOnly, pins],
  )
  // How similar recorded gaps ended at the next open (#14): the app's own record, never a forecast.
  const past = useMemo(() => {
    const history = parseHistory(data?.history)
    const r = hero?.row.reading
    if (!history || !r || r.gap === null) return null
    return historyLine(summarise(history, { issuer: r.quote.issuer, session: r.session, gapPct: r.gap * 100 }))
  }, [data, hero])
  // The dot breathes while the board is fresh and goes grey once the last scan is 10+ minutes old.
  const live = data?.origin === 'live' && now.getTime() - new Date(data.generatedAt).getTime() < 10 * 60_000
  // Only a pull shows the spinner; the timed background refetch updates the board quietly.
  const [pulling, setPulling] = useState(false)

  return (
    <ScrollView
      className="flex-1 bg-white dark:bg-night"
      contentContainerClassName="gap-5 px-4 py-3"
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl
          refreshing={pulling}
          onRefresh={async () => {
            setPulling(true)
            setNow(new Date())
            await Promise.all([quotes.refetch(), holdings.owner ? holdings.query.refetch() : undefined])
            // Re-sort on the fresh data, not the board as it was before the pull.
            setResort((n) => n + 1)
            setPulling(false)
            void Haptics.selectionAsync()
          }}
        />
      }
    >
      <View className="flex-row flex-wrap items-center gap-2">
        <SessionChip label={holiday ?? SESSION_LABEL[session]} tone={sessionTone(session)} />
        {data ? (
          <View className="flex-row items-center gap-1.5">
            <LiveDot live={live} />
            <Text className="text-xs text-neutral-500 dark:text-dim">
              {data.origin === 'sample' ? 'Sample capture · ' : 'Scanned '}
              {data.origin === 'sample'
                ? new Date(data.generatedAt).toUTCString()
                : ago(new Date(data.generatedAt), now)}
            </Text>
          </View>
        ) : null}
      </View>
      {quotes.isError ? (
        <Text className="text-sm text-amber-600 dark:text-premium">
          Could not refresh. Showing the last board you loaded.
        </Text>
      ) : null}

      <Stagger index={0}>
        <GapUiHero hero={hero} />
      </Stagger>
      {past ? <Text className="-mt-3 px-1 text-xs text-neutral-500 dark:text-dim">{past}</Text> : null}
      <GapUiHoldings holdings={holdings} />
      <GapUiTestAlertHint />
      <GapBarLegend />
      {resortable ? (
        <Text className="text-xs text-neutral-500 dark:text-dim">
          Order held while you browse · pull down to re-sort by widest gap
        </Text>
      ) : null}

      {stocks.length > 3 ? (
        <View className="flex-row items-center gap-2">
          <TextInput
            accessibilityLabel="Search stocks"
            autoCapitalize="none"
            autoCorrect={false}
            className="flex-1 rounded-xl border border-neutral-200 px-3 py-2 text-sm text-neutral-900 dark:border-line dark:bg-panel dark:text-ink"
            onChangeText={setQuery}
            placeholder={`Search ${stocks.length} stocks`}
            placeholderTextColor="#8A8F98"
            value={query}
          />
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: pinnedOnly }}
            className={`rounded-xl border px-3 py-2 ${pinnedOnly ? 'border-amber-500 dark:border-premium' : 'border-neutral-200 dark:border-line'}`}
            onPress={() => {
              void Haptics.selectionAsync()
              setPinnedOnly((v) => !v)
            }}
          >
            <Text className="text-sm text-neutral-900 dark:text-ink">★ Pinned</Text>
          </Pressable>
        </View>
      ) : null}
      {shown.length === 0 && stocks.length ? (
        <Text className="text-sm text-neutral-500 dark:text-dim">
          {pinnedOnly && !query ? 'No pinned stocks yet. Tap ☆ on a stock to pin it.' : 'No stock matches.'}
        </Text>
      ) : null}

      {shown.map(({ stock, live: liveRows, folded }, si) => (
        <View key={stock.id} className="gap-3">
          <View className="flex-row items-end justify-between gap-3 border-b border-neutral-200 pb-2 dark:border-line">
            <View className="min-w-0 flex-1 flex-row items-center gap-3">
              <Pressable
                accessibilityLabel={pins.includes(stock.id) ? `Unpin ${stock.name}` : `Pin ${stock.name} for alerts`}
                accessibilityRole="button"
                hitSlop={10}
                onPress={() => {
                  void Haptics.selectionAsync()
                  toggle(stock.id)
                }}
              >
                <Text className="text-xl text-amber-500 dark:text-premium">{pins.includes(stock.id) ? '★' : '☆'}</Text>
              </Pressable>
              <StockLogo image={stock.image} />
              <View className="min-w-0 flex-1">
                <Text className="text-xs font-bold uppercase tracking-widest text-neutral-500 dark:text-dim">
                  {stock.ticker}
                </Text>
                {/* Long CoinGecko names (#67): short name, smaller step, two lines at most, then shrink to fit. */}
                <Text
                  accessibilityLabel={stock.name}
                  adjustsFontSizeToFit
                  className={cn(
                    'font-bold text-neutral-900 dark:text-ink',
                    TITLE_CLASS[titleSize(shortName(stock.name))],
                  )}
                  minimumFontScale={0.8}
                  numberOfLines={2}
                >
                  {shortName(stock.name)}
                </Text>
              </View>
            </View>
            <View className="shrink-0 items-end">
              <Text className="text-lg font-bold tabular-nums text-neutral-900 dark:text-ink">
                {usd(stock.reference.priceUsd)}
              </Text>
              <Text className="text-xs text-neutral-500 dark:text-dim">share price</Text>
            </View>
          </View>
          {liveRows.map(({ reading, signals }, ri) => (
            <Stagger index={1 + si * 2 + ri} key={reading.quote.mint}>
              <GapUiWrapperRow
                footer={
                  <GapUiActRow
                    heldTokens={holdings.held[reading.quote.mint] ?? 0}
                    live={data?.origin === 'live'}
                    reading={reading}
                    signals={signals}
                    thresholds={thresholds}
                  />
                }
                reading={reading}
                signals={signals}
                thresholds={thresholds}
              />
            </Stagger>
          ))}
          {folded.length ? (
            <Text className="text-xs text-neutral-500 dark:text-dim">
              {folded
                .map(
                  ({ reading }) =>
                    `${ISSUERS[reading.quote.issuer].name}: ${
                      reading.state === 'ok'
                        ? 'no price'
                        : STATE_LABEL[reading.state]
                            .replace(/^No /, 'no ')
                            .replace(/^Pool /, 'pool ')
                            .replace(/^Market /, 'market ')
                    }`,
                )
                .join(' · ')}
            </Text>
          ) : null}
        </View>
      ))}

      <Pressable accessibilityRole="link" onPress={() => void Linking.openURL('https://www.coingecko.com')}>
        <Text className="text-center text-xs text-neutral-500 underline dark:text-dim">Data provided by CoinGecko</Text>
      </Pressable>
    </ScrollView>
  )
}
