import { router } from 'expo-router'
import { useShareIntentContext } from 'expo-share-intent'
import { useEffect } from 'react'

import { parseTarget } from '@/features/sniff/util/sniff-parse-address'

/**
 * Text shared into Sniff (Android share sheet, from Telegram, X, a browser...) lands here,
 * whether the app was closed or already open: find the token, open its report.
 */
export function SniffShareListener() {
  const { hasShareIntent, isReady, shareIntent, resetShareIntent } = useShareIntentContext()

  useEffect(() => {
    if (!isReady || !hasShareIntent) return
    const target = parseTarget([shareIntent.text, shareIntent.webUrl].filter(Boolean).join(' '))
    if (!target) {
      router.push('/shared')
      return
    }
    resetShareIntent()
    if (target.kind === 'token') router.push({ params: { mint: target.mint }, pathname: '/token/[mint]' })
    else router.push({ params: { pool: target.address }, pathname: '/pool/[pool]' })
  }, [hasShareIntent, isReady, shareIntent, resetShareIntent])

  return null
}
