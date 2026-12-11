import { useQuery } from '@tanstack/react-query'
import { useEffect, useSyncExternalStore } from 'react'
import { createMMKV } from 'react-native-mmkv'

import { sniffApi } from '@/features/sniff/data-access/sniff-api'
import { sniff, type SniffResult, type Verdict } from '@/features/sniff/util/sniff-risk'

/** Full report for one mint: one proxy call, scored on the phone. */
export function useTokenSniff(mint: string | undefined) {
  const query = useQuery({
    enabled: !!mint,
    queryKey: ['sniff', 'token', mint],
    queryFn: async () => {
      const report = await sniffApi.token(mint!)
      if (!report.info && !report.pools) throw new Error('Coingecko has no data for this address yet.')
      return { report, result: sniff(report) }
    },
    staleTime: 30_000,
  })

  const result = query.data?.result
  useEffect(() => {
    if (mint && result) rememberScan(mint, result)
  }, [mint, result])

  return query
}

/** Dexscreener / GeckoTerminal links point at a pool: find its token. */
export function usePoolMint(pool: string | undefined) {
  return useQuery({
    enabled: !!pool,
    queryKey: ['sniff', 'pool', pool],
    queryFn: () => sniffApi.poolToMint(pool!),
    staleTime: Infinity,
  })
}

export function useFeed(kind: 'trending' | 'new') {
  return useQuery({
    queryKey: ['sniff', 'feed', kind],
    queryFn: async () => {
      const res = await sniffApi.feed(kind)
      const tokens = new Map((res.included ?? []).map((t) => [t.id, t.attributes]))
      return (res.data ?? []).slice(0, 12).map((p) => {
        const baseId = p.relationships?.base_token?.data?.id ?? ''
        const token = tokens.get(baseId)
        const tx = p.attributes.transactions?.h1 ?? {}
        return {
          mint: token?.address ?? baseId.replace('solana_', ''),
          name: token?.name ?? p.attributes.name ?? '?',
          symbol: token?.symbol ?? '?',
          image: token?.image_url && token.image_url !== 'missing.png' ? token.image_url : undefined,
          reserveUsd: Number(p.attributes.reserve_in_usd ?? 0),
          change1h: Number(p.attributes.price_change_percentage?.h1 ?? 0),
          createdAt: p.attributes.pool_created_at,
          buys1h: tx.buys ?? 0,
          sells1h: tx.sells ?? 0,
        }
      })
    },
    staleTime: 60_000,
  })
}

// --- recent scans, kept on the phone ---------------------------------------

export interface RecentScan {
  mint: string
  name: string
  symbol: string
  image?: string
  score: number
  verdict: Verdict
  at: number
}

const storage = createMMKV({ id: 'sniff' })
const KEY = 'recent-scans'
const listeners = new Set<() => void>()
let cached: RecentScan[] | undefined

function readRecent(): RecentScan[] {
  if (!cached) {
    try {
      cached = JSON.parse(storage.getString(KEY) ?? '[]') as RecentScan[]
    } catch {
      cached = []
    }
  }
  return cached
}

export function rememberScan(mint: string, r: SniffResult) {
  const next = [
    { mint, name: r.name, symbol: r.symbol, image: r.image, score: r.score, verdict: r.verdict, at: Date.now() },
    ...readRecent().filter((s) => s.mint !== mint),
  ].slice(0, 20)
  cached = next
  storage.set(KEY, JSON.stringify(next))
  listeners.forEach((l) => l())
}

export function clearRecent() {
  cached = []
  storage.remove(KEY)
  listeners.forEach((l) => l())
}

export function useRecentScans(): RecentScan[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    readRecent,
    readRecent,
  )
}
