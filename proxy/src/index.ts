/**
 * Sniff proxy: the only place the Coingecko API key lives.
 *
 * The Android app never sees the key. It calls this worker, which forwards a
 * small allowlist of Coingecko onchain endpoints, fans the token report out in
 * parallel, and caches answers at the edge so a judge tapping around can't burn
 * the rate limit.
 *
 * Without a key (local dev) it falls back to the public GeckoTerminal API,
 * which serves the same onchain data minus trades and top holders.
 */

/** The two bits of the Workers runtime this file uses (keeps it free of @cloudflare/workers-types). */
interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void
}

export interface Env {
  COINGECKO_API_KEY?: string
  CG_PLAN?: 'pro' | 'demo'
}

const NETWORK = 'solana'
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

type Upstream = { base: string; headers: Record<string, string>; onchainPrefix: string; source: string }

function upstream(env: Env): Upstream {
  const key = env.COINGECKO_API_KEY?.trim()
  if (key && env.CG_PLAN === 'demo') {
    return {
      base: 'https://api.coingecko.com/api/v3',
      headers: { 'x-cg-demo-api-key': key },
      onchainPrefix: '/onchain',
      source: 'coingecko-demo',
    }
  }
  if (key) {
    return {
      base: 'https://pro-api.coingecko.com/api/v3',
      headers: { 'x-cg-pro-api-key': key },
      onchainPrefix: '/onchain',
      source: 'coingecko',
    }
  }
  return {
    base: 'https://api.geckoterminal.com/api/v2',
    headers: {},
    onchainPrefix: '',
    source: 'geckoterminal-public',
  }
}

async function cg(up: Upstream, path: string): Promise<{ ok: boolean; status: number; body: unknown }> {
  const res = await fetch(`${up.base}${up.onchainPrefix}${path}`, {
    headers: { accept: 'application/json', ...up.headers },
  })
  let body: unknown = null
  try {
    body = await res.json()
  } catch {
    body = null
  }
  return { ok: res.ok, status: res.status, body }
}

function json(data: unknown, status = 200, maxAge = 0): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': maxAge > 0 ? `public, max-age=${maxAge}` : 'no-store',
      'access-control-allow-origin': '*',
    },
  })
}

/** One call from the app = the whole token report, every part independent. */
async function tokenReport(up: Upstream, mint: string) {
  const t = `/networks/${NETWORK}/tokens/${mint}`
  const parts = {
    info: `${t}/info`,
    pools: `${t}/pools?page=1&include=base_token,quote_token`,
    trades: `${t}/trades?trade_volume_in_usd_greater_than=0`,
    holders: `${t}/top_holders?holders=20`,
    ohlcv: `${t}/ohlcv/hour?aggregate=1&limit=48`,
  } as const
  const names = Object.keys(parts) as (keyof typeof parts)[]
  const results = await Promise.all(
    names.map((n) => cg(up, parts[n]).catch(() => ({ ok: false, status: 0, body: null }))),
  )
  const out: Record<string, unknown> = {}
  const missing: Record<string, number> = {}
  names.forEach((n, i) => {
    const r = results[i]
    if (r.ok) out[n] = r.body
    else missing[n] = r.status
  })
  return { mint, network: NETWORK, source: up.source, fetchedAt: new Date().toISOString(), ...out, missing }
}

async function route(req: Request, env: Env, url: URL): Promise<Response> {
  const up = upstream(env)
  const parts = url.pathname.split('/').filter(Boolean)

  if (parts[0] === 'health') return json({ ok: true, source: up.source })
  if (parts[0] !== 'v1') return json({ error: 'not found' }, 404)

  // GET /v1/token/:mint -> full report
  if (parts[1] === 'token' && parts[2]) {
    if (!BASE58.test(parts[2])) return json({ error: 'not a Solana address' }, 400)
    const report = await tokenReport(up, parts[2])
    if (!('info' in report) && !('pools' in report)) return json({ error: 'token not found', ...report }, 404, 15)
    return json(report, 200, 30)
  }

  // GET /v1/pool/:address -> { mint } of the pool's base token (Dexscreener / GeckoTerminal links)
  if (parts[1] === 'pool' && parts[2]) {
    if (!BASE58.test(parts[2])) return json({ error: 'not a Solana address' }, 400)
    const r = await cg(up, `/networks/${NETWORK}/pools/${parts[2]}`)
    const id = (r.body as { data?: { relationships?: { base_token?: { data?: { id?: string } } } } })?.data
      ?.relationships?.base_token?.data?.id
    if (!r.ok || !id) return json({ error: 'pool not found' }, 404, 15)
    return json({ pool: parts[2], mint: id.replace(`${NETWORK}_`, '') }, 200, 3600)
  }

  // GET /v1/prices?mints=a,b,c -> onchain prices for a wallet's holdings
  if (parts[1] === 'prices') {
    const mints = (url.searchParams.get('mints') ?? '')
      .split(',')
      .filter((m) => BASE58.test(m))
      .slice(0, 30)
    if (!mints.length) return json({ error: 'mints required' }, 400)
    const r = await cg(
      up,
      `/simple/networks/${NETWORK}/token_price/${mints.join(',')}?include_24hr_price_change=true&include_total_reserve_in_usd=true`,
    )
    return json(r.body ?? { error: 'upstream' }, r.ok ? 200 : 502, 30)
  }

  // GET /v1/feed/trending | /v1/feed/new -> what people are about to ape into
  if (parts[1] === 'feed' && (parts[2] === 'trending' || parts[2] === 'new')) {
    const path = parts[2] === 'trending' ? 'trending_pools' : 'new_pools'
    const r = await cg(up, `/networks/${NETWORK}/${path}?include=base_token&page=1`)
    return json(r.body ?? { error: 'upstream' }, r.ok ? 200 : 502, 60)
  }

  return json({ error: 'not found' }, 404)
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (req.method !== 'GET') return json({ error: 'GET only' }, 405)
    const url = new URL(req.url)
    const cache = (caches as unknown as { default: Cache }).default
    const cacheKey = new Request(url.toString(), { method: 'GET' })
    const hit = await cache.match(cacheKey)
    if (hit) return hit
    const res = await route(req, env, url)
    if (res.status === 200 && res.headers.get('cache-control')?.includes('max-age')) {
      ctx.waitUntil(cache.put(cacheKey, res.clone()))
    }
    return res
  },
}
