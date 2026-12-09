import Ionicons from '@expo/vector-icons/Ionicons'
import { Link } from 'expo-router'
import { Stack } from 'expo-router/stack'
import { Pressable } from 'react-native'

import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiHeaderTitle } from '@/features/shell/ui/shell-ui-page-header'

export default function GapsLayout() {
  const { foregroundColor, navigationHeaderOptions, tintColor } = useTheme()

  return (
    <Stack screenOptions={{ gestureEnabled: true, ...navigationHeaderOptions }}>
      <Stack.Screen
        name="index"
        options={{
          headerTitle: () => (
            <ShellUiHeaderTitle
              foregroundColor={foregroundColor}
              icon="pulse-outline"
              tintColor={tintColor}
              title="GapWatch"
            />
          ),
          headerRight: () => (
            <Link asChild href="/alerts">
              <Pressable accessibilityLabel="Alert settings" hitSlop={12}>
                <Ionicons color={tintColor} name="options-outline" size={24} />
              </Pressable>
            </Link>
          ),
          title: 'GapWatch',
        }}
      />
      <Stack.Screen name="alerts" options={{ title: 'Alerts' }} />
      <Stack.Screen name="act" options={{ title: 'Act on alert' }} />
      <Stack.Screen name="diligence" options={{ title: 'Due diligence' }} />
    </Stack>
  )
}
