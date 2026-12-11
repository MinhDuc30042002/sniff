import type { TokenReport } from '@/features/sniff/util/sniff-risk'

/**
 * The app only ever talks to our proxy: the Coingecko API key stays on the
 * server, never in the APK. Override with EXPO_PUBLIC_SNIFF_PROXY at build time.
 */
export const SNIFF_PROXY = (process.env.EXPO_PUBLIC_SNIFF_PROXY ?? 'https://sniff-proxy.workers.dev').replace(/\/$/, '')

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${SNIFF_PROXY}${path}`, { headers: { accept: 'application/json' } })
  const body = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`)
  return body
}

export const sniffApi = {
  token: (mint: string) => get<TokenReport>(`/v1/token/${mint}`),
  poolToMint: (pool: string) => get<{ pool: string; mint: string }>(`/v1/pool/${pool}`),
  prices: (mints: string[]) =>
    get<{
      data?: {
        attributes?: {
          token_prices?: Record<string, string>
          h24_price_change_percentage?: Record<string, string>
          total_reserve_in_usd?: Record<string, string>
        }
      }
    }>(`/v1/prices?mints=${mints.join(',')}`),
  feed: (kind: 'trending' | 'new') => get<FeedResponse>(`/v1/feed/${kind}`),
}

export interface FeedPool {
  id: string
  attributes: {
    name?: string
    address?: string
    reserve_in_usd?: string
    pool_created_at?: string
    price_change_percentage?: Record<string, string>
    transactions?: Record<string, { buys?: number; sells?: number }>
    volume_usd?: Record<string, string>
  }
  relationships?: { base_token?: { data?: { id?: string } } }
}

export interface FeedResponse {
  data?: FeedPool[]
  included?: { id: string; attributes?: { address?: string; name?: string; symbol?: string; image_url?: string } }[]
}
