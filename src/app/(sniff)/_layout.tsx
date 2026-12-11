import { Stack } from 'expo-router/stack'

import { ClusterUiSelect } from '@/features/cluster/ui/cluster-ui-select'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiHeaderTitle } from '@/features/shell/ui/shell-ui-page-header'

export default function SniffLayout() {
  const { foregroundColor, navigationHeaderOptions, tintColor } = useTheme()

  return (
    <Stack screenOptions={{ gestureEnabled: true, ...navigationHeaderOptions }}>
      <Stack.Screen
        name="index"
        options={{
          headerRight: () => <ClusterUiSelect contentWidth={280} triggerClassName="min-w-36 rounded-xl px-3 py-2" />,
          headerTitle: () => (
            <ShellUiHeaderTitle
              foregroundColor={foregroundColor}
              icon="paw-outline"
              tintColor={tintColor}
              title="Sniff"
            />
          ),
          title: 'Sniff',
        }}
      />
      <Stack.Screen name="token/[mint]" options={{ title: 'Report' }} />
      <Stack.Screen name="pool/[pool]" options={{ title: 'Report' }} />
      <Stack.Screen name="bag/[owner]" options={{ title: 'Bag check' }} />
      <Stack.Screen name="shared" options={{ title: 'Shared to Sniff' }} />
      <Stack.Screen
        name="scan"
        options={{ animation: 'slide_from_bottom', headerShown: false, presentation: 'fullScreenModal' }}
      />
    </Stack>
  )
}
