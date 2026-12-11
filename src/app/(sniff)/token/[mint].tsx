import { useLocalSearchParams } from 'expo-router'

import { SniffFeatureReport } from '@/features/sniff/sniff-feature-report'

export default function TokenReport() {
  const { mint } = useLocalSearchParams<{ mint: string }>()
  return <SniffFeatureReport mint={mint} />
}
