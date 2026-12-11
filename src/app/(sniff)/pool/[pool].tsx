import { useLocalSearchParams } from 'expo-router'

import { SniffFeatureReport } from '@/features/sniff/sniff-feature-report'

export default function PoolReport() {
  const { pool } = useLocalSearchParams<{ pool: string }>()
  return <SniffFeatureReport pool={pool} />
}
