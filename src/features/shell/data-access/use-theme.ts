import * as SystemUI from 'expo-system-ui'
import { useEffect } from 'react'
import { createMMKV } from 'react-native-mmkv'
import { Uniwind, useUniwind } from 'uniwind'

export type Theme = 'dark' | 'light' | 'system'
export type ThemeOption = { label: string; name: Theme }

const ACTIVE_TINT = '#9945FF'
const BG_DARK = '#0B0E1A'
const BG_LIGHT = '#FFFFFF'
const FG_DARK = '#E8ECF5'
const FG_LIGHT = '#111827'
const MUTED_DARK = '#8A93AD'
const MUTED_LIGHT = '#6B7280'

const themes: ThemeOption[] = [
  { label: 'Dark', name: 'dark' },
  { label: 'Light', name: 'light' },
  { label: 'System', name: 'system' },
]

export interface UseThemeResult {
  activeTheme: Theme
  backgroundColor: string
  foregroundColor: string
  iconColor: { default: string; selected: string }
  indicatorColor: string
  isDark: boolean
  isLight: boolean
  mutedColor: string
  navigationHeaderOptions: {
    headerShadowVisible: false
    headerStyle: { backgroundColor: string }
    headerTitleAlign: 'left'
    headerTintColor: string
    headerTitleStyle: { color: string }
  }
  theme: 'dark' | 'light'
  themes: ThemeOption[]
  tintColor: string
}

const prefs = createMMKV({ id: 'gapwatch-theme' })
const THEME_KEY = 'theme:v1'

export function setTheme(theme: Theme) {
  prefs.set(THEME_KEY, theme)
  Uniwind.setTheme(theme)
}

/** GapWatch opens in its dark after-hours look until the user picks another theme. */
export function applyStoredTheme() {
  const stored = prefs.getString(THEME_KEY)
  Uniwind.setTheme(stored === 'light' || stored === 'system' ? stored : 'dark')
}

export function useTheme(): UseThemeResult {
  const { hasAdaptiveThemes, theme } = useUniwind()
  const isDark = theme === 'dark'
  const isLight = theme === 'light'
  const backgroundColor = isLight ? BG_LIGHT : BG_DARK
  const foregroundColor = isLight ? FG_LIGHT : FG_DARK
  const mutedColor = isLight ? MUTED_LIGHT : MUTED_DARK

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(backgroundColor).catch(() => undefined)
  }, [backgroundColor])

  return {
    activeTheme: hasAdaptiveThemes ? 'system' : theme,
    backgroundColor,
    foregroundColor,
    iconColor: { default: mutedColor, selected: ACTIVE_TINT },
    indicatorColor: isLight ? '#F1E8FF' : '#232C4A',
    isDark,
    isLight,
    mutedColor,
    navigationHeaderOptions: {
      headerShadowVisible: false,
      headerStyle: { backgroundColor },
      headerTitleAlign: 'left',
      headerTintColor: ACTIVE_TINT,
      headerTitleStyle: { color: foregroundColor },
    },
    theme,
    themes,
    tintColor: ACTIVE_TINT,
  }
}
