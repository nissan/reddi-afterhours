import * as Haptics from 'expo-haptics'
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, ScrollView, Text, View } from 'react-native'

import { DD_ENABLED, useDdCard, useDdQuote, useDdRun } from '@/features/gap/data-access/use-dd-card'
import { isMint } from '@/features/gap/dd/dd-types'
import { ISSUERS, type IssuerId } from '@/features/gap/gap-engine'
import { DdCardView } from '@/features/gap/ui/catalog/card-renderer'
import { ago } from '@/features/gap/ui/gap-format'
import { Squish } from '@/features/gap/ui/gap-ui-motion'

function Note({ children }: { children: string }) {
  return <Text className="text-sm text-neutral-500 dark:text-dim">{children}</Text>
}

/** Token due diligence on one wrapper mint, composed by Reddi-REDD's agent (#65). Optional: the board never waits on it. */
export function GapFeatureDiligence() {
  const params = useLocalSearchParams<{ mint?: string; symbol?: string; issuer?: string }>()
  const mint = isMint(params.mint ?? '') ? (params.mint as string) : ''
  const symbol = (params.symbol ?? '').slice(0, 20)
  const issuer = ISSUERS[params.issuer as IssuerId]
  const [asked, setAsked] = useState(false)
  const run = useDdRun(mint)
  const started = run.data?.kind === 'started'
  const card = useDdCard(mint, started)
  const quote = useDdQuote(mint, asked)

  return (
    <ScrollView className="flex-1 bg-white dark:bg-night" contentContainerClassName="gap-4 p-4 pb-12">
      <View className="gap-1">
        <Text className="text-2xl font-bold text-neutral-900 dark:text-ink">{symbol || 'Wrapper'}</Text>
        <Text className="text-xs text-neutral-500 dark:text-dim">
          Token due diligence on this wrapper&apos;s Solana mint{issuer ? `, issued by ${issuer.name}` : ''}. Composed
          by Reddi-REDD&apos;s agent from CoinGecko data and checked on this phone before it is shown.
        </Text>
      </View>

      {!DD_ENABLED || !mint ? (
        <Note>Due diligence needs the live GapWatch service.</Note>
      ) : card.isPending ? (
        <ActivityIndicator />
      ) : card.isError ? (
        <Note>Reddi-REDD could not be reached. The board is unaffected.</Note>
      ) : card.data.kind === 'invalid' ? (
        <Note>This brief did not pass GapWatch&apos;s checks, so it is not shown.</Note>
      ) : card.data.kind === 'card' ? (
        <View className="gap-3">
          <DdCardView card={card.data.card} />
          <Text className="text-[10px] text-neutral-400 dark:text-dim">
            Reddi-REDD run {card.data.card.runId.slice(0, 8)} · started{' '}
            {ago(new Date(card.data.card.startedAt), new Date())}
            {card.data.card.synthetic ? ' · sample data' : ''}
          </Text>
        </View>
      ) : started ? (
        <View className="flex-row items-center gap-2">
          <ActivityIndicator />
          <Note>Brief requested. Reddi-REDD takes two to five minutes; this page checks every 15 seconds.</Note>
        </View>
      ) : (
        <View className="gap-3 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-line dark:bg-panel">
          <Note>Reddi-REDD has no brief on this token yet.</Note>
          {!asked ? (
            <Squish
              accessibilityRole="button"
              className="self-start rounded-full bg-neutral-900 px-4 py-1.5 dark:bg-panel-2"
              onPress={() => setAsked(true)}
            >
              <Text className="text-sm font-bold text-white">What would a brief cost?</Text>
            </Squish>
          ) : quote.isPending ? (
            <ActivityIndicator />
          ) : !quote.data ? (
            <Note>Reddi-REDD can&apos;t brief this token right now.</Note>
          ) : (
            <View className="gap-2">
              <Text className="text-sm text-neutral-900 dark:text-ink">
                A new brief costs {quote.data.quoteUsdc} USDC on Solana devnet, paid from Reddi-REDD&apos;s own budget.
                Your wallet is not asked to sign anything.
              </Text>
              <Squish
                accessibilityHint="Asks Reddi-REDD to run a paid devnet brief"
                accessibilityRole="button"
                className="self-start rounded-full bg-emerald-600 px-4 py-1.5 dark:bg-sol-green"
                disabled={run.isPending}
                onPress={() => {
                  void Haptics.selectionAsync()
                  run.mutate()
                }}
              >
                <Text className="text-sm font-bold text-white dark:text-night">
                  Run the brief · {quote.data.quoteUsdc} USDC
                </Text>
              </Squish>
              {run.data?.kind === 'off' ? <Note>New briefs are switched off for this build.</Note> : null}
              {run.data?.kind === 'refused' ? <Note>{`Reddi-REDD refused: ${run.data.reason}.`}</Note> : null}
            </View>
          )}
        </View>
      )}
    </ScrollView>
  )
}
