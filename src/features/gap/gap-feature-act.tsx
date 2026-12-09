import * as Haptics from 'expo-haptics'
import { useLocalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { cn } from 'heroui-native/utils'

import {
  actGate,
  isWalletRejection,
  reviewQuote,
  USDC_DECIMALS,
  type ActSide,
  type QuoteReview,
} from '@/features/gap/act'
import { shortName } from '@/features/gap/board-view'
import { ISSUERS, readGap } from '@/features/gap/gap-engine'
import { fmtTokens } from '@/features/gap/holdings'
import { toBaseUnits, type JupiterOrder } from '@/features/gap/jupiter'
import { referenceOf } from '@/features/gap/quotes'
import { explorerTx, useActQuote, useActSign, useMintDecimals } from '@/features/gap/data-access/use-act'
import { useHoldings } from '@/features/gap/data-access/use-holdings'
import { useQuotes } from '@/features/gap/data-access/use-quotes'
import { useThresholds } from '@/features/gap/data-access/use-thresholds'
import { fmtGap, usd } from '@/features/gap/ui/gap-format'
import { Squish } from '@/features/gap/ui/gap-ui-motion'

const BUY_PRESETS = ['10', '25', '100']
const REDUCE_SHARES = [0.25, 0.5, 1]

/** Round down to the mint's decimals, so a "100%" preset never asks to sell more than is held. */
function floorTo(v: number, decimals: number): string {
  const d = Math.min(decimals, 9)
  const s = (Math.floor(v * 10 ** d) / 10 ** d).toFixed(d)
  return d > 0 ? s.replace(/0+$/, '').replace(/\.$/, '') : s
}

function Line({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' }) {
  return (
    <View className="flex-row items-baseline justify-between">
      <Text className="text-sm text-neutral-500 dark:text-dim">{label}</Text>
      <Text
        className={cn('text-sm font-semibold tabular-nums text-neutral-900 dark:text-ink', {
          'text-emerald-700 dark:text-sol-green': tone === 'good',
          'text-red-600 dark:text-risk': tone === 'bad',
        })}
      >
        {value}
      </Text>
    </View>
  )
}

function QuoteCard({ review, symbol }: { review: QuoteReview; symbol: string }) {
  const buy = review.side === 'buy'
  const insideBand = review.ceilingUsd === null || review.pricePerTokenUsd <= review.ceilingUsd
  return (
    <View className="gap-2 rounded-2xl border border-neutral-200 p-4 dark:border-line dark:bg-panel">
      <Text className="text-xs font-bold uppercase tracking-widest text-neutral-500 dark:text-dim">Jupiter quote</Text>
      <Line label="You pay" value={buy ? `${usd(review.pay)} USDC` : `${fmtTokens(review.pay)} ${symbol}`} />
      <Line label="You get" value={buy ? `${fmtTokens(review.receive)} ${symbol}` : `${usd(review.receive)} USDC`} />
      <Line
        label="At least, after slippage"
        value={buy ? `${fmtTokens(review.receiveAtLeast)} ${symbol}` : `${usd(review.receiveAtLeast)} USDC`}
      />
      <Line label="Price per token" value={usd(review.pricePerTokenUsd)} />
      <Line label="Share price per token" value={usd(review.fairTokenUsd)} />
      <Line label="Against the share" tone={review.vsFair <= 0 ? 'good' : 'bad'} value={fmtGap(review.vsFair)} />
      {review.ceilingUsd !== null ? (
        <Line
          label="Your band ceiling"
          tone={insideBand ? 'good' : 'bad'}
          value={`${usd(review.ceilingUsd)} ${insideBand ? '· inside' : '· above'}`}
        />
      ) : null}
      <Line
        label="Price impact"
        tone={review.impactPct > 1 ? 'bad' : undefined}
        value={`${review.impactPct.toFixed(2)}%`}
      />
      <Line
        label="Fees"
        value={`${(review.feeBps / 100).toFixed(2)}% · network ${review.networkFeeSol.toFixed(6)} SOL`}
      />
      <Line label="Slippage limit" value={`${(review.slippageBps / 100).toFixed(2)}% · via ${review.router}`} />
    </View>
  )
}

/** Act (buy under the band) or Reduce (sell a held wrapper) from an alert (issue #16). */
export function GapFeatureAct() {
  const params = useLocalSearchParams<{ mint?: string; side?: string }>()
  const side: ActSide = params.side === 'reduce' ? 'reduce' : 'buy'
  const mint = typeof params.mint === 'string' ? params.mint : undefined
  const wallet = useMobileWallet()
  const quotes = useQuotes()
  const { thresholds } = useThresholds()
  const holdings = useHoldings(quotes.data)
  const decimals = useMintDecimals(mint)
  const quote = useActQuote()
  const sign = useActSign()
  const [amount, setAmount] = useState(side === 'buy' ? '25' : '')
  const [order, setOrder] = useState<JupiterOrder | null>(null)
  const [step, setStep] = useState<'idle' | 'connecting' | 'quoting'>('idle')
  /** Why Jupiter could not build a transaction for this wallet, e.g. "Insufficient funds". */
  const [notice, setNotice] = useState<string | null>(null)

  // Re-read the live board, never the alert's snapshot: the gap may have moved since it fired.
  const found = useMemo(() => {
    for (const stock of quotes.data?.stocks ?? []) {
      const w = stock.wrappers.find((x) => x.mint === mint)
      if (w) return { stock, reading: readGap(w, referenceOf(stock), new Date()) }
    }
    return undefined
  }, [quotes.data, mint])

  if (!found) {
    return (
      <View className="flex-1 items-center justify-center bg-white p-6 dark:bg-night">
        {quotes.isPending ? (
          <ActivityIndicator />
        ) : (
          <Text className="text-neutral-500">This wrapper is not on the board.</Text>
        )}
      </View>
    )
  }

  const { stock, reading } = found
  const symbol = reading.quote.symbol
  const held = holdings.held[reading.quote.mint] ?? 0
  const sample = quotes.data?.origin !== 'live'
  const gate = sample
    ? { ok: false as const, reason: 'sample board, not live prices' }
    : actGate(reading, thresholds, side, held)
  const inputDecimals = side === 'buy' ? USDC_DECIMALS : decimals.data
  const units = inputDecimals === undefined ? null : toBaseUnits(amount, inputDecimals)
  const review =
    order && decimals.data !== undefined ? reviewQuote(order, reading, thresholds, side, decimals.data) : null
  const busy = step !== 'idle' || sign.isPending

  const fetchQuote = async (taker?: string) => {
    if (!mint || units === null) return null
    setStep('quoting')
    try {
      const next = await quote.mutateAsync({ side, mint, amount: units, taker })
      setOrder(next)
      return next
    } catch {
      return null
    } finally {
      setStep('idle')
    }
  }

  const signInWallet = async () => {
    if (!mint || decimals.data === undefined) return
    sign.reset()
    setNotice(null)
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    let taker = wallet.account?.address.toString()
    if (!taker) {
      setStep('connecting')
      try {
        taker = (await wallet.connect()).address.toString()
      } catch {
        setStep('idle')
        return
      } finally {
        setStep('idle')
      }
    }
    // A fresh quote for this wallet, read against the band again right before the wallet opens.
    const fresh = await fetchQuote(taker)
    if (!fresh) return
    const checked = reviewQuote(fresh, reading, thresholds, side, decimals.data)
    if (checked.block) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
      return
    }
    // Jupiter quotes anyone but only builds a transaction the wallet can pay for. Say why, plainly,
    // rather than sending the user round "get a new quote".
    if (!fresh.transaction) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
      setNotice(
        /insufficient/i.test(fresh.errorMessage ?? '')
          ? side === 'buy'
            ? 'Your wallet does not hold enough USDC on Solana mainnet for this amount, so there is nothing to sign.'
            : `Your wallet does not hold enough ${symbol} for this amount, so there is nothing to sign.`
          : `Jupiter could not build this swap for your wallet${fresh.errorMessage ? `: ${fresh.errorMessage}` : ''}.`,
      )
      return
    }
    sign.mutate(
      { order: fresh, review: checked, mint, taker },
      {
        onError: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
        onSuccess: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
      },
    )
  }

  const rejected = sign.isError && isWalletRejection(sign.error)

  return (
    <ScrollView className="flex-1 bg-white dark:bg-night" contentContainerClassName="gap-4 px-4 py-3">
      <View className="gap-1">
        <Text className="text-xs font-bold uppercase tracking-widest text-neutral-500 dark:text-dim">
          {side === 'buy' ? 'Act on a buy-in' : 'Reduce a held wrapper'} · Solana mainnet
        </Text>
        <Text className="text-2xl font-bold text-neutral-900 dark:text-ink">
          {side === 'buy' ? 'Buy' : 'Sell'} {symbol}
        </Text>
        <Text className="text-sm text-neutral-500 dark:text-dim">
          {ISSUERS[reading.quote.issuer].name} · {shortName(stock.name)} share {usd(stock.reference.priceUsd)} · now{' '}
          {fmtGap(reading.gap)} vs the share
        </Text>
      </View>

      {!gate.ok ? (
        <View className="rounded-2xl bg-neutral-100 p-4 dark:bg-panel-2">
          <Text className="text-base font-semibold text-neutral-900 dark:text-ink">
            {side === 'buy' ? 'Act' : 'Reduce'} is off: {gate.reason}
          </Text>
          <Text className="mt-1 text-sm text-neutral-500 dark:text-dim">
            Nothing to sign. The board re-checks this every scan.
          </Text>
        </View>
      ) : (
        <>
          <View className="gap-2">
            <Text className="text-sm text-neutral-600 dark:text-neutral-300">
              {side === 'buy' ? 'Amount in USDC' : `Amount of ${symbol} to sell (you hold ${fmtTokens(held)})`}
            </Text>
            <TextInput
              accessibilityLabel={side === 'buy' ? 'Amount in USDC' : `Amount of ${symbol}`}
              className="rounded-xl border border-neutral-200 px-4 py-3 text-xl font-bold text-neutral-900 dark:border-line dark:text-ink"
              inputMode="decimal"
              onChangeText={(t) => {
                setAmount(t)
                setOrder(null)
                setNotice(null)
                sign.reset()
              }}
              placeholder="0.00"
              value={amount}
            />
            <View className="flex-row gap-2">
              {(side === 'buy'
                ? BUY_PRESETS.map((v) => ({ label: `$${v}`, value: v }))
                : REDUCE_SHARES.map((f) => ({ label: `${f * 100}%`, value: floorTo(held * f, decimals.data ?? 0) }))
              ).map((p) => (
                <Pressable
                  accessibilityRole="button"
                  className="rounded-full bg-neutral-100 px-3 py-1.5 dark:bg-panel-2"
                  key={p.label}
                  onPress={() => {
                    setAmount(p.value)
                    setOrder(null)
                    setNotice(null)
                    sign.reset()
                  }}
                >
                  <Text className="text-sm font-semibold text-neutral-900 dark:text-white">{p.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <Squish
            accessibilityRole="button"
            className={cn('items-center rounded-2xl bg-neutral-900 px-4 py-4 dark:bg-panel-2', {
              'opacity-50': units === null || busy,
            })}
            disabled={units === null || busy}
            onPress={() => void fetchQuote(wallet.account?.address.toString())}
          >
            <Text className="text-base font-semibold text-white">
              {step === 'quoting' && !sign.isPending ? 'Getting a quote…' : 'Get a quote'}
            </Text>
          </Squish>
          {quote.isError ? <Text className="text-sm text-red-600">{quote.error.message}</Text> : null}
          {decimals.isError ? (
            <Text className="text-sm text-red-600">Could not read the token from Solana mainnet.</Text>
          ) : null}

          {review ? <QuoteCard review={review} symbol={symbol} /> : null}
          {review?.block ? (
            <Text className="text-base font-semibold text-red-600 dark:text-risk">
              Not offered for signing: {review.block}.
            </Text>
          ) : null}

          {review && !review.block && !sign.isSuccess ? (
            <>
              <Squish
                accessibilityRole="button"
                className={cn('items-center rounded-2xl bg-violet-600 px-4 py-4 dark:bg-sol-purple', {
                  'opacity-60': busy,
                })}
                disabled={busy}
                onPress={() => void signInWallet()}
              >
                <Text className="text-base font-semibold text-white">
                  {step === 'connecting'
                    ? 'Connecting your wallet…'
                    : sign.isPending
                      ? 'Waiting for your wallet…'
                      : 'Review and sign in your wallet'}
                </Text>
              </Squish>
              <Text className="text-xs text-neutral-500 dark:text-dim">
                Your wallet shows the transaction and you approve or reject it there. GapWatch never holds your keys.
                Real funds on Solana mainnet.
              </Text>
            </>
          ) : null}
        </>
      )}

      {notice ? (
        <View className="rounded-2xl bg-neutral-100 p-4 dark:bg-panel-2">
          <Text className="text-base font-semibold text-neutral-900 dark:text-ink">{notice}</Text>
          <Text className="mt-1 text-sm text-neutral-500 dark:text-dim">Nothing was sent.</Text>
        </View>
      ) : null}
      {rejected ? (
        <View className="rounded-2xl bg-neutral-100 p-4 dark:bg-panel-2">
          <Text className="text-base font-semibold text-neutral-900 dark:text-ink">Rejected in your wallet.</Text>
          <Text className="mt-1 text-sm text-neutral-500 dark:text-dim">
            Nothing was sent, and the alert stays open.
          </Text>
        </View>
      ) : sign.isError ? (
        <Text className="text-sm text-red-600">{sign.error.message}</Text>
      ) : null}

      {sign.isSuccess ? (
        <View className="gap-2 rounded-2xl bg-emerald-50 p-4 dark:bg-sol-green-soft">
          <Text className="text-base font-semibold text-emerald-800 dark:text-sol-green">Swap landed on Solana.</Text>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(explorerTx(sign.data.signature))}>
            <Text className="text-sm text-emerald-800 underline dark:text-sol-green">
              {sign.data.signature.slice(0, 8)}…{sign.data.signature.slice(-8)} on Solscan
            </Text>
          </Pressable>
        </View>
      ) : null}

      <Text className="text-center text-xs text-neutral-500 dark:text-dim">
        Quotes and routing by Jupiter. Prices: data provided by CoinGecko.
      </Text>
    </ScrollView>
  )
}
