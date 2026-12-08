import { useEffect, useState, type ReactNode } from 'react'
import { Animated, Image, Text, View } from 'react-native'
import { cn } from 'heroui-native/utils'

import type { IssuerId, Thresholds } from '@/features/gap/gap-engine'
import { barGeometry, type SessionTone, type Tone } from '@/features/gap/board-view'
import { GlidingMarker } from '@/features/gap/ui/gap-ui-motion'

export const TONE_TEXT: Record<Tone, string> = {
  risk: 'text-red-600 dark:text-risk',
  band: 'text-emerald-600 dark:text-sol-green',
  premium: 'text-amber-600 dark:text-premium',
  discount: 'text-sky-600 dark:text-sky-300',
  idle: 'text-neutral-400 dark:text-dim',
}

const TONE_FILL: Record<Tone, string> = {
  risk: 'bg-red-500 dark:bg-risk',
  band: 'bg-emerald-500 dark:bg-sol-green',
  premium: 'bg-amber-500 dark:bg-premium',
  discount: 'bg-sky-500 dark:bg-sky-300',
  idle: 'bg-neutral-400 dark:bg-dim',
}

export const TONE_BORDER: Record<Tone, string> = {
  risk: 'border-red-500 dark:border-risk',
  band: 'border-emerald-500 dark:border-sol-green',
  premium: 'border-neutral-200 dark:border-line',
  discount: 'border-neutral-200 dark:border-line',
  idle: 'border-neutral-200 dark:border-line',
}

const SESSION_CHIP: Record<SessionTone, string> = {
  open: 'bg-emerald-100 text-emerald-800 dark:bg-sol-green-soft dark:text-sol-green',
  extended: 'bg-amber-100 text-amber-800 dark:bg-premium-soft dark:text-premium',
  closed: 'bg-indigo-100 text-indigo-800 dark:bg-closed-soft dark:text-closed',
}

export function SessionChip({ label, tone }: { label: string; tone: SessionTone }) {
  return (
    <Text className={cn('overflow-hidden rounded-full px-3 py-1 text-xs font-bold uppercase', SESSION_CHIP[tone])}>
      {label}
    </Text>
  )
}

/** A soft pulsing dot that says the board is live. */
export function LiveDot({ live }: { live: boolean }) {
  const [pulse] = useState(() => new Animated.Value(0))
  useEffect(() => {
    if (!live) return
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { duration: 900, toValue: 1, useNativeDriver: true }),
        Animated.timing(pulse, { duration: 900, toValue: 0, useNativeDriver: true }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [live, pulse])
  return (
    <View className="h-3 w-3 items-center justify-center">
      {live ? (
        <Animated.View
          className="absolute h-3 w-3 rounded-full bg-sol-green"
          style={{
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.2] }) }],
          }}
        />
      ) : null}
      <View className={cn('h-2 w-2 rounded-full', live ? 'bg-sol-green' : 'bg-dim')} />
    </View>
  )
}

const ISSUER_BADGE: Record<IssuerId, { mark: string; color: string }> = {
  xstocks: { mark: 'x', color: '#1D4ED8' },
  ondo: { mark: 'On', color: '#0F766E' },
  backpack: { mark: 'Bp', color: '#E11D48' },
  securitize: { mark: 'Sz', color: '#7C3AED' },
}

/** The token's CoinGecko image, else the issuer's, else our monogram badge. */
export function TokenMark({
  image,
  issuerImage,
  issuer,
  size = 36,
}: {
  image?: string
  issuerImage?: string
  issuer: IssuerId
  size?: number
}) {
  const [failed, setFailed] = useState<string[]>([])
  const uri = [image, issuerImage].find((u) => u && !failed.includes(u))
  if (!uri) return <IssuerBadge issuer={issuer} size={size} />
  return (
    <LogoPlate radius={size * 0.28} size={size}>
      <Image
        accessibilityIgnoresInvertColors
        onError={() => setFailed((f) => [...f, uri])}
        resizeMode="contain"
        source={{ uri }}
        style={{ height: size * 0.8, width: size * 0.8 }}
      />
    </LogoPlate>
  )
}

/** A company logo from CoinGecko, or nothing. */
export function StockLogo({ image, size = 32 }: { image?: string; size?: number }) {
  const [failed, setFailed] = useState(false)
  if (!image || failed) return null
  return (
    <LogoPlate radius={size / 2} size={size}>
      <Image
        accessibilityIgnoresInvertColors
        onError={() => setFailed(true)}
        resizeMode="contain"
        source={{ uri: image }}
        style={{ height: size * 0.78, width: size * 0.78 }}
      />
    </LogoPlate>
  )
}

/** A light plate so dark or grey logos stay legible on the dark theme. */
function LogoPlate({ size, radius, children }: { size: number; radius: number; children: ReactNode }) {
  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: '#F4F6FB',
        borderRadius: radius,
        height: size,
        justifyContent: 'center',
        overflow: 'hidden',
        width: size,
      }}
    >
      {children}
    </View>
  )
}

/** A monogram badge per issuer (not their trademarks). */
export function IssuerBadge({ issuer, size = 36 }: { issuer: IssuerId; size?: number }) {
  const b = ISSUER_BADGE[issuer]
  return (
    <View
      className="items-center justify-center rounded-xl"
      style={{ backgroundColor: b.color, height: size, width: size }}
    >
      <Text className="text-sm font-black text-white">{b.mark}</Text>
    </View>
  )
}

/**
 * The gap bar: centred on the share price, the risk band shaded, the fair-value band in green
 * below the centre, and a marker where this token trades.
 */
export function GapBar({ gap, thresholds, tone }: { gap: number; thresholds: Thresholds; tone: Tone }) {
  const g = barGeometry(gap, thresholds)
  const pct = (x: number) => `${(x * 100).toFixed(2)}%` as const
  return (
    <View accessibilityElementsHidden className="gap-1">
      <View className="h-3 justify-center">
        <View className="absolute inset-x-0 h-1.5 rounded-full bg-neutral-200 dark:bg-panel-2" />
        <View
          className="absolute h-1.5 bg-neutral-300 dark:bg-line"
          style={{ left: pct(g.riskLow), width: pct(g.riskHigh - g.riskLow) }}
        />
        <View
          className="absolute h-1.5 bg-emerald-200 dark:bg-sol-green-soft"
          style={{ left: pct(g.riskLow), width: pct(g.bandLow - g.riskLow) }}
        />
        <View className="absolute h-3 w-px bg-neutral-500 dark:bg-dim" style={{ left: '50%' }} />
        <GlidingMarker
          at={g.marker}
          className={String(cn('h-3 w-3 rounded-full border-2 border-white dark:border-night', TONE_FILL[tone]))}
        />
      </View>
      <View className="flex-row justify-between">
        <Text className="text-xs tabular-nums text-neutral-400 dark:text-dim">−{g.scalePct.toFixed(1)}%</Text>
        <Text className="text-xs text-neutral-400 dark:text-dim">share price</Text>
        <Text className="text-xs tabular-nums text-neutral-400 dark:text-dim">+{g.scalePct.toFixed(1)}%</Text>
      </View>
    </View>
  )
}

/** One key for every gap bar on the board. */
export function GapBarLegend() {
  return (
    <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
      <View className="flex-row items-center gap-1.5">
        <View className="h-1.5 w-4 rounded-full bg-emerald-200 dark:bg-sol-green-soft" />
        <Text className="text-xs text-neutral-500 dark:text-dim">fair-value band</Text>
      </View>
      <View className="flex-row items-center gap-1.5">
        <View className="h-1.5 w-4 rounded-full bg-neutral-300 dark:bg-line" />
        <Text className="text-xs text-neutral-500 dark:text-dim">within threshold</Text>
      </View>
      <View className="flex-row items-center gap-1.5">
        <View className="h-1.5 w-px bg-neutral-500 dark:bg-dim" />
        <Text className="text-xs text-neutral-500 dark:text-dim">share price</Text>
      </View>
    </View>
  )
}
