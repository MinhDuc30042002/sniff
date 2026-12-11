import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import { useShareIntentContext } from 'expo-share-intent'
import { Button } from 'heroui-native/button'
import { Spinner } from 'heroui-native/spinner'
import { useEffect } from 'react'
import { Text, View } from 'react-native'

import { parseTarget } from '@/features/sniff/util/sniff-parse-address'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'

/**
 * Landing screen for the Android share sheet: someone long-presses a call in
 * Telegram or a post on X, taps Share -> Sniff, and lands on the verdict.
 */
export function SniffFeatureShared() {
  const { hasShareIntent, shareIntent, resetShareIntent, isReady } = useShareIntentContext()
  const shared = [shareIntent.text, shareIntent.webUrl].filter(Boolean).join(' ')
  const target = parseTarget(shared)

  useEffect(() => {
    if (!hasShareIntent || !target) return
    resetShareIntent()
    if (target.kind === 'token') router.replace({ params: { mint: target.mint }, pathname: '/token/[mint]' })
    else router.replace({ params: { pool: target.address }, pathname: '/pool/[pool]' })
  }, [hasShareIntent, target, resetShareIntent])

  if (!isReady || (hasShareIntent && target)) {
    return (
      <ShellUiPage centered>
        <Spinner size="lg" />
      </ShellUiPage>
    )
  }

  return (
    <ShellUiPage centered>
      <View className="items-center gap-3 px-6">
        <Ionicons color="#9CA3AF" name="paw-outline" size={44} />
        <Text className="text-center text-lg font-semibold text-neutral-900 dark:text-white">
          No token in what you shared
        </Text>
        {shared ? (
          <Text className="text-center text-sm text-neutral-500" numberOfLines={4}>
            {shared}
          </Text>
        ) : null}
        <Text className="text-center text-sm text-neutral-500">
          Share a message or link that contains a Solana token address.
        </Text>
        <Button
          onPress={() => {
            resetShareIntent()
            router.replace('/')
          }}
          variant="outline"
        >
          <Button.Label>Open Sniff</Button.Label>
        </Button>
      </View>
    </ShellUiPage>
  )
}
