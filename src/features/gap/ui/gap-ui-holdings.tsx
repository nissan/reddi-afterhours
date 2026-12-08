import * as Haptics from 'expo-haptics'
import { ActivityIndicator, Text, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { cn } from 'heroui-native/utils'

import { fmtTokens, type Holding } from '@/features/gap/holdings'
import { usd } from '@/features/gap/ui/gap-format'
import { Squish } from '@/features/gap/ui/gap-ui-motion'
import type { useHoldings } from '@/features/gap/data-access/use-holdings'

function signedUsd(v: number | null): string {
  if (v === null) return '—'
  return `${v >= 0 ? '+' : '−'}${usd(Math.abs(v))}`
}

function HoldingRow({ h }: { h: Holding }) {
  const over = (h.diffUsd ?? 0) >= 0
  return (
    <View accessibilityLabel={`You hold ${fmtTokens(h.tokens)} ${h.quote.symbol}`} className="gap-1">
      <View className="flex-row items-baseline justify-between">
        <Text className="text-base font-semibold text-neutral-900 dark:text-ink">
          {fmtTokens(h.tokens)} {h.quote.symbol}
        </Text>
        <Text
          className={cn(
            'text-base font-bold tabular-nums',
            h.diffUsd === null
              ? 'text-neutral-400 dark:text-dim'
              : over
                ? 'text-amber-600 dark:text-premium'
                : 'text-sky-600 dark:text-sky-300',
          )}
        >
          {signedUsd(h.diffUsd)}
        </Text>
      </View>
      <Text className="text-xs text-neutral-500 dark:text-dim">
        {h.shares === h.tokens ? '' : `${fmtTokens(h.shares)} ${h.ticker} shares · `}
        {usd(h.valueAtTokenUsd)} at token price · {usd(h.valueAtShareUsd)} at share price
      </Text>
    </View>
  )
}

/** "What you hold" card at the top of the board (issue #15). */
export function GapUiHoldings({ holdings }: { holdings: ReturnType<typeof useHoldings> }) {
  const wallet = useMobileWallet()
  const { owner, rows, query } = holdings
  const total = rows.reduce((sum, h) => (h.diffUsd === null ? sum : sum + h.diffUsd), 0)

  return (
    <View className="gap-3 rounded-2xl border border-neutral-200 p-4 dark:border-line dark:bg-panel">
      <View className="flex-row items-baseline justify-between">
        <Text className="text-xs font-bold uppercase tracking-widest text-neutral-500 dark:text-dim">
          Your wrappers
        </Text>
        {rows.length ? (
          <Text className="text-xs text-neutral-500 dark:text-dim">{signedUsd(total)} vs the shares</Text>
        ) : null}
      </View>

      {!owner ? (
        <>
          <Text className="text-sm text-neutral-600 dark:text-neutral-300">
            Connect a wallet to watch what it holds and see your exposure in dollars. Read only: no transaction.
          </Text>
          <Squish
            accessibilityRole="button"
            className="items-center rounded-xl bg-neutral-100 px-4 py-3 dark:bg-panel-2"
            onPress={() => {
              void Haptics.selectionAsync()
              void wallet.connect().catch(() => undefined)
            }}
          >
            <Text className="text-sm font-semibold text-neutral-900 dark:text-white">Connect wallet</Text>
          </Squish>
        </>
      ) : query.isPending ? (
        <View className="flex-row items-center gap-2">
          <ActivityIndicator size="small" />
          <Text className="text-sm text-neutral-500 dark:text-dim">Reading your wallet on Solana mainnet…</Text>
        </View>
      ) : query.isError && !rows.length ? (
        <Text className="text-sm text-amber-600 dark:text-premium">
          Could not read your wallet right now. Pull to refresh to try again.
        </Text>
      ) : rows.length ? (
        rows.map((h) => <HoldingRow h={h} key={h.quote.mint} />)
      ) : (
        <Text className="text-sm text-neutral-600 dark:text-neutral-300">
          Nothing held: this wallet has none of the wrappers below. Every wrapper on the board stays watched, and alerts
          show percentages.
        </Text>
      )}
      {owner ? (
        <Text className="text-xs text-neutral-500 dark:text-dim">
          {owner.slice(0, 4)}…{owner.slice(-4)} · Token and Token-2022 accounts on mainnet
        </Text>
      ) : null}
    </View>
  )
}
