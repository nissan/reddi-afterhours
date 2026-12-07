/**
 * Motion that explains a change in the data, not decoration. Every effect here is instant when the
 * phone's Reduce Motion setting is on.
 */
import * as Haptics from 'expo-haptics'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Pressable, Text, View, type PressableProps } from 'react-native'
import Animated, {
  FadeInDown,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

// Long enough to read as a roll; the clock starts at the first painted frame, so a busy JS thread
// right after new data lands can't swallow most of it.
const ROLL_MS = 650

/** A number that rolls from its last value to the new one. */
export function RollingNumber({
  value,
  format,
  className,
}: {
  value: number | null
  format: (v: number | null) => string
  className?: string
}) {
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    const start = from.current
    from.current = value
    if (reduced || value === null || start === null || start === value) {
      setShown(value)
      return
    }
    let t0 = 0
    let raf = 0
    const tick = (ts: number) => {
      if (!t0) t0 = ts
      const k = Math.min(1, (ts - t0) / ROLL_MS)
      const eased = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2
      setShown(start + (value - start) * eased)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, reduced])
  return <Text className={className}>{format(shown)}</Text>
}

/** A brief wash of colour over a card when its value moves: amber up, cyan down. */
export function ChangeFlash({ value }: { value: number | null }) {
  const reduced = useReducedMotion()
  const opacity = useSharedValue(0)
  const prev = useRef(value)
  const [up, setUp] = useState(true)
  useEffect(() => {
    const before = prev.current
    prev.current = value
    if (reduced || before === null || value === null || before === value) return
    setUp(value > before)
    opacity.value = withSequence(withTiming(0.22, { duration: 120 }), withTiming(0, { duration: 600 }))
  }, [value, reduced, opacity])
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }))
  return (
    <Animated.View
      pointerEvents="none"
      className={up ? 'absolute inset-0 rounded-2xl bg-premium' : 'absolute inset-0 rounded-2xl bg-sky-300'}
      style={style}
    />
  )
}

/** A marker that springs to its new place along a bar of known width. */
export function GlidingMarker({ at, className }: { at: number; className?: string }) {
  const reduced = useReducedMotion()
  const [width, setWidth] = useState(0)
  const x = useSharedValue(at)
  useEffect(() => {
    x.value = reduced ? at : withSpring(at, { damping: 18, stiffness: 140 })
  }, [at, reduced, x])
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * width - 6 }] }))
  return (
    <View
      className="absolute inset-x-0 h-3"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      pointerEvents="none"
    >
      {width > 0 ? <Animated.View className={className} style={style} /> : null}
    </View>
  )
}

/** Cards fade and rise in, a beat apart, and slide when the order changes. */
export function Stagger({ index, children }: { index: number; children: ReactNode }) {
  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index, 8) * 70).duration(480)}
      layout={LinearTransition.springify().damping(20)}
    >
      {children}
    </Animated.View>
  )
}

/** A slow glow on the border of a card that needs attention. */
export function Glow({ active, className }: { active: boolean; className: string }) {
  const reduced = useReducedMotion()
  const o = useSharedValue(0)
  useEffect(() => {
    o.value = active && !reduced ? withRepeat(withTiming(1, { duration: 1100 }), -1, true) : withTiming(active ? 1 : 0)
  }, [active, reduced, o])
  const style = useAnimatedStyle(() => ({ opacity: 0.25 + 0.75 * o.value }))
  if (!active) return null
  return <Animated.View pointerEvents="none" className={className} style={style} />
}

/** A pressable that gives a little under the finger. */
export function Squish({ children, onPressIn, onPressOut, ...rest }: PressableProps & { children: ReactNode }) {
  const reduced = useReducedMotion()
  const s = useSharedValue(1)
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }))
  return (
    <Animated.View style={style}>
      <Pressable
        {...rest}
        onPressIn={(e) => {
          if (!reduced) s.set(withSpring(0.94, { damping: 15, stiffness: 400 }))
          onPressIn?.(e)
        }}
        onPressOut={(e) => {
          s.set(withSpring(1, { damping: 12, stiffness: 300 }))
          onPressOut?.(e)
        }}
      >
        {children}
      </Pressable>
    </Animated.View>
  )
}

/** Shake sideways once each time `trigger` changes (for errors). */
export function useShake(trigger: unknown) {
  const reduced = useReducedMotion()
  const x = useSharedValue(0)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (!trigger || reduced) return
    x.value = withSequence(
      withTiming(-8, { duration: 50 }),
      withTiming(8, { duration: 70 }),
      withTiming(-5, { duration: 60 }),
      withTiming(0, { duration: 60 }),
    )
  }, [trigger, reduced, x])
  return useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
}

/** A light tick when fresh data lands after a pull to refresh. */
export function useRefreshTick(stamp: string | undefined, pulling: boolean) {
  const last = useRef(stamp)
  useEffect(() => {
    if (pulling && stamp && stamp !== last.current) void Haptics.selectionAsync()
    last.current = stamp
  }, [stamp, pulling])
}
