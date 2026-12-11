/**
 * Turns a Coingecko onchain token report into a verdict a person can act on
 * in five seconds: what could go wrong, in plain words, with the number that
 * proves it.
 *
 * Pure functions only, so the rules run (and are tested) outside React Native.
 */

export type CheckStatus = 'good' | 'warn' | 'bad' | 'unknown'
export type Verdict = 'ok' | 'careful' | 'danger'

export interface SniffCheck {
  id: string
  title: string
  status: CheckStatus
  /** Plain-language finding, with the number that backs it. */
  detail: string
  /** How much this finding pulls the score down when it fails (0..1). */
  weight: number
}

export interface SniffResult {
  name: string
  symbol: string
  image?: string
  priceUsd?: number
  change1h?: number
  change24h?: number
  liquidityUsd: number
  mainPool?: { name: string; address: string; dex?: string; reserveUsd: number; createdAt?: string }
  score: number
  verdict: Verdict
  headline: string
  checks: SniffCheck[]
  /** Price impact of selling $100 / $1,000 into the main pool, in percent. */
  sellImpact: { usd: number; pct: number }[]
  gtScore?: number
  holdersCount?: number
  top10Pct?: number
  sparkline: number[]
  source: string
}

// --- Coingecko onchain shapes (only the fields we read) --------------------

type Attr<T> = { id?: string; type?: string; attributes: T; relationships?: Record<string, { data?: { id: string } }> }

export interface TokenInfoAttrs {
  name?: string
  symbol?: string
  image_url?: string
  gt_score?: number
  gt_score_details?: Record<string, number>
  holders?: { count?: number; distribution_percentage?: Record<string, string> }
  mint_authority?: string | null
  freeze_authority?: string | null
  is_honeypot?: boolean | string | null
}

export interface PoolAttrs {
  name?: string
  address?: string
  reserve_in_usd?: string
  pool_created_at?: string
  base_token_price_usd?: string
  quote_token_price_usd?: string
  price_change_percentage?: Record<string, string>
  transactions?: Record<string, { buys?: number; sells?: number; buyers?: number; sellers?: number }>
  volume_usd?: Record<string, string>
}

export interface TradeAttrs {
  kind?: 'buy' | 'sell'
  volume_in_usd?: string
  tx_from_address?: string
  block_timestamp?: string
}

export interface HolderRow {
  address?: string
  label?: string | null
  percentage?: string
  amount?: string
}

export interface TokenReport {
  mint: string
  source: string
  info?: { data?: Attr<TokenInfoAttrs> }
  pools?: {
    data?: Attr<PoolAttrs>[]
    included?: Attr<{ address?: string; name?: string; symbol?: string; image_url?: string }>[]
  }
  trades?: { data?: Attr<TradeAttrs>[] }
  holders?: { data?: { attributes?: { holders?: HolderRow[] } } }
  ohlcv?: { data?: { attributes?: { ohlcv_list?: number[][] } } }
  missing?: Record<string, number>
}

// --- helpers ---------------------------------------------------------------

/** Tokens whose mint and freeze authority belong to a regulated issuer, not to an anonymous dev. */
const ISSUER_CONTROLLED: Record<string, string> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'Circle',
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'Tether',
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo': 'Paxos',
  HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr: 'Circle',
}

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isFinite(n) ? n : undefined
}

export const fmtUsd = (n: number): string => {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`
  if (n >= 1e3) return `$${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k`
  return `$${n.toFixed(n >= 10 ? 0 : 2)}`
}

const fmtPct = (n: number): string => `${n >= 10 || n <= -10 ? n.toFixed(0) : n.toFixed(1)}%`

export function ageLabel(iso: string | undefined, now: number): string | undefined {
  if (!iso) return undefined
  const ms = now - Date.parse(iso)
  if (!Number.isFinite(ms) || ms < 0) return undefined
  const h = ms / 3.6e6
  if (h < 1) return `${Math.max(1, Math.round(ms / 6e4))} min`
  if (h < 48) return `${Math.round(h)} h`
  return `${Math.round(h / 24)} days`
}

/** Constant-product pool: selling `usd` into a pool holding `reserve` (both sides) moves price by ~this. */
export function sellImpactPct(usd: number, reserveUsd: number): number {
  if (reserveUsd <= 0) return 100
  const side = reserveUsd / 2
  // price after = (side / (side + usd))^2 of price before, for x*y=k
  const after = (side / (side + usd)) ** 2
  return (1 - after) * 100
}

// --- the rules -------------------------------------------------------------

export function sniff(report: TokenReport, now = Date.now()): SniffResult {
  const info = report.info?.data?.attributes ?? {}
  const pools = (report.pools?.data ?? []).map((p) => p.attributes).filter(Boolean)
  // Rank pools by real 24h volume: a fake pool can claim any reserve, not real trades.
  const vol = (p: PoolAttrs) => num(p.volume_usd?.h24) ?? 0
  const res = (p: PoolAttrs) => num(p.reserve_in_usd) ?? 0
  const main = [...pools].sort((a, b) => vol(b) - vol(a) || res(b) - res(a))[0]
  const mainReserve = main ? res(main) : 0
  const traded = pools.filter((p) => vol(p) > 0)
  // Ignore any pool claiming more than 50x the reserve of the pool where the trading happens.
  const liquidityUsd = (traded.length ? traded : pools)
    .map(res)
    .filter((r) => r <= Math.max(mainReserve, 1) * 50)
    .reduce((s, r) => s + r, 0)
  const checks: SniffCheck[] = []
  const add = (c: SniffCheck) => checks.push(c)

  // 1. Can anyone print more? (Regulated stablecoins keep mint and freeze by design.)
  const issuer = ISSUER_CONTROLLED[report.mint]
  const mint = issuer ? 'issuer' : info.mint_authority
  add(
    mint === 'issuer'
      ? {
          id: 'mint',
          title: 'Supply managed by its issuer',
          status: 'good',
          detail: `${issuer} mints and burns it against reserves: normal for a regulated stablecoin.`,
          weight: 0.2,
        }
      : mint === 'no'
        ? {
            id: 'mint',
            title: 'Supply is fixed',
            status: 'good',
            detail: 'Mint authority is revoked: nobody can print more.',
            weight: 0.2,
          }
        : mint === 'yes'
          ? {
              id: 'mint',
              title: 'Creator can print more',
              status: 'bad',
              detail: 'Mint authority is live: new tokens can be minted and dumped on you.',
              weight: 0.2,
            }
          : {
              id: 'mint',
              title: 'Mint authority unknown',
              status: 'unknown',
              detail: 'Coingecko has no mint authority data for this token yet.',
              weight: 0.1,
            },
  )

  // 2. Can my tokens be frozen?
  const freeze = issuer ? 'issuer' : info.freeze_authority
  add(
    freeze === 'issuer'
      ? {
          id: 'freeze',
          title: 'Freezable by a regulated issuer',
          status: 'good',
          detail: `${issuer} can freeze accounts on legal order (sanctions, theft). Not a rug risk.`,
          weight: 0.2,
        }
      : freeze === 'no'
        ? {
            id: 'freeze',
            title: 'Your tokens can’t be frozen',
            status: 'good',
            detail: 'Freeze authority is revoked.',
            weight: 0.2,
          }
        : freeze === 'yes'
          ? {
              id: 'freeze',
              title: 'Your tokens can be frozen',
              status: 'bad',
              detail: 'Freeze authority is live: the issuer can lock your balance so you can’t sell.',
              weight: 0.25,
            }
          : {
              id: 'freeze',
              title: 'Freeze authority unknown',
              status: 'unknown',
              detail: 'No freeze authority data yet.',
              weight: 0.1,
            },
  )

  // 3. Honeypot
  if (info.is_honeypot === true || info.is_honeypot === 'yes') {
    add({
      id: 'honeypot',
      title: 'Flagged as a honeypot',
      status: 'bad',
      detail: 'Buys go through but sells may fail.',
      weight: 0.5,
    })
  }

  // 4. Can I get out? Liquidity and what a sell does to price.
  const sellImpact = [100, 1000].map((usd) => ({ usd, pct: sellImpactPct(usd, mainReserve) }))
  const impact1k = sellImpact[1].pct
  add(
    !pools.length
      ? {
          id: 'liquidity',
          title: 'No trading pool found',
          status: 'bad',
          detail: 'Coingecko sees no DEX pool: you may have nowhere to sell.',
          weight: 0.35,
        }
      : mainReserve < 10_000
        ? {
            id: 'liquidity',
            title: 'Thin liquidity',
            status: 'bad',
            detail: `Only ${fmtUsd(mainReserve)} in the main pool: selling $1,000 would drop the price ~${fmtPct(impact1k)}.`,
            weight: mainReserve < 5_000 ? 0.4 : 0.3,
          }
        : mainReserve < 100_000
          ? {
              id: 'liquidity',
              title: 'Shallow liquidity',
              status: 'warn',
              detail: `${fmtUsd(mainReserve)} in the main pool: selling $1,000 moves the price ~${fmtPct(impact1k)}.`,
              weight: 0.2,
            }
          : {
              id: 'liquidity',
              title: 'Deep liquidity',
              status: 'good',
              detail: `${fmtUsd(liquidityUsd)} across ${pools.length} pool${pools.length > 1 ? 's' : ''}: selling $1,000 moves the price ~${fmtPct(impact1k)}.`,
              weight: 0.2,
            },
  )

  // 5. How new is it?
  const oldest = pools
    .map((p) => p.pool_created_at)
    .filter(Boolean)
    .sort()[0]
  const age = ageLabel(oldest, now)
  if (oldest && age) {
    const hours = (now - Date.parse(oldest)) / 3.6e6
    add(
      hours < 1
        ? {
            id: 'age',
            title: 'Launched minutes ago',
            status: 'bad',
            detail: `First pool opened ${age} ago. Most rugs happen in the first hours.`,
            weight: 0.2,
          }
        : hours < 24
          ? {
              id: 'age',
              title: 'Brand new',
              status: 'warn',
              detail: `First pool opened ${age} ago. Most rugs happen in the first day.`,
              weight: 0.15,
            }
          : hours < 24 * 7
            ? {
                id: 'age',
                title: 'Days old',
                status: 'warn',
                detail: `Trading for ${age}: still young for a memecoin.`,
                weight: 0.06,
              }
            : { id: 'age', title: 'Has a history', status: 'good', detail: `Trading for ${age}.`, weight: 0.05 },
    )
  }

  // 6. Who holds it?
  const top10 = num(info.holders?.distribution_percentage?.top_10)
  const holdersCount = num(info.holders?.count)
  const topRows = report.holders?.data?.attributes?.holders ?? []
  const biggest = topRows.map((h) => ({ ...h, pct: num(h.percentage) ?? 0 })).sort((a, b) => b.pct - a.pct)[0]
  const oldestPool = pools
    .map((p) => p.pool_created_at)
    .filter(Boolean)
    .sort()[0]
  const daysOld = oldestPool ? (now - Date.parse(oldestPool)) / 8.64e7 : 0
  const established = daysOld >= 90 && liquidityUsd >= 1_000_000
  if (top10 !== undefined && top10 > 30 && established) {
    add({
      id: 'holders',
      title: 'Big holders, likely exchanges',
      status: 'warn',
      detail: `Top 10 wallets hold ${fmtPct(top10)}. For a token this old and liquid that is usually exchanges, treasuries and pools, but check the biggest wallet${biggest && biggest.pct >= 5 ? ` (${fmtPct(biggest.pct)})` : ''}.`,
      weight: 0.1,
    })
  } else if (top10 !== undefined) {
    const whale =
      biggest && biggest.pct >= 5
        ? ` The biggest wallet${biggest.label ? ` (${biggest.label})` : ''} holds ${fmtPct(biggest.pct)}.`
        : ''
    add(
      top10 > 50
        ? {
            id: 'holders',
            title: 'A few wallets own it',
            status: 'bad',
            detail: `Top 10 wallets hold ${fmtPct(top10)} of supply.${whale}`,
            weight: 0.25,
          }
        : top10 > 30
          ? {
              id: 'holders',
              title: 'Concentrated holders',
              status: 'warn',
              detail: `Top 10 wallets hold ${fmtPct(top10)} of supply.${whale}`,
              weight: 0.15,
            }
          : {
              id: 'holders',
              title: 'Widely held',
              status: 'good',
              detail: `Top 10 wallets hold ${fmtPct(top10)}${holdersCount ? ` across ${holdersCount.toLocaleString('en-US')} holders` : ''}.`,
              weight: 0.15,
            },
    )
  } else if (holdersCount !== undefined && holdersCount < 300) {
    add({
      id: 'holders',
      title: 'Very few holders',
      status: 'warn',
      detail: `Only ${holdersCount} wallets hold it.`,
      weight: 0.15,
    })
  } else {
    add({
      id: 'holders',
      title: 'Holders not indexed yet',
      status: 'unknown',
      detail: 'Nobody can see who owns the supply yet, including you.',
      weight: 0.15,
    })
  }

  // 7. Who is selling right now?
  const buys = pools.reduce((s, p) => s + (p.transactions?.h1?.buys ?? 0), 0)
  const sells = pools.reduce((s, p) => s + (p.transactions?.h1?.sells ?? 0), 0)
  const change1h = num(main?.price_change_percentage?.h1)
  const change24h = num(main?.price_change_percentage?.h24)
  const recent = (report.trades?.data ?? []).map((t) => t.attributes)
  const bigSells = recent.filter((t) => t.kind === 'sell' && (num(t.volume_in_usd) ?? 0) >= 1000)
  const bigSellUsd = bigSells.reduce((s, t) => s + (num(t.volume_in_usd) ?? 0), 0)
  const bigSellers = new Set(bigSells.map((t) => t.tx_from_address)).size
  if (change1h !== undefined && change1h <= -20) {
    add({
      id: 'pressure',
      title: 'Being dumped',
      status: 'bad',
      detail: `Down ${fmtPct(Math.abs(change1h))} in the last hour, ${sells} sells vs ${buys} buys.`,
      weight: 0.25,
    })
  } else if (change1h !== undefined && change1h <= -10) {
    add({
      id: 'pressure',
      title: 'Falling',
      status: 'warn',
      detail: `Down ${fmtPct(Math.abs(change1h))} in the last hour: ${sells} sells vs ${buys} buys.`,
      weight: 0.15,
    })
  } else if (change1h !== undefined && change1h >= 100) {
    add({
      id: 'pressure',
      title: 'Already pumped',
      status: 'warn',
      detail: `Up ${fmtPct(change1h)} in the last hour: buying now may be someone else’s exit.`,
      weight: 0.2,
    })
  } else if (buys + sells >= 20 && sells > buys * 1.5) {
    add({
      id: 'pressure',
      title: 'More sellers than buyers',
      status: 'warn',
      detail: `Last hour: ${sells} sells vs ${buys} buys${bigSellers ? `; ${bigSellers} wallet${bigSellers > 1 ? 's' : ''} sold ${fmtUsd(bigSellUsd)} in big trades` : ''}.`,
      weight: 0.15,
    })
  } else if (buys + sells > 0) {
    add({
      id: 'pressure',
      title: 'Balanced trading',
      status: 'good',
      detail: `Last hour: ${buys} buys, ${sells} sells${change1h !== undefined ? `, price ${change1h >= 0 ? '+' : ''}${fmtPct(change1h)}` : ''}.`,
      weight: 0.1,
    })
  } else {
    add({
      id: 'pressure',
      title: 'No trades this hour',
      status: 'warn',
      detail: 'Nobody traded it in the last hour: hard to exit.',
      weight: 0.15,
    })
  }

  // 7b. The day's trend: a token that lost half its value today is being exited.
  if (change24h !== undefined && change24h <= -40) {
    add({
      id: 'trend',
      title: change24h <= -70 ? 'Collapsed today' : 'Bleeding today',
      status: change24h <= -70 ? 'bad' : 'warn',
      detail: `Down ${fmtPct(Math.abs(change24h))} in 24 hours.`,
      weight: 0.15,
    })
  }

  // 8. Coingecko's own trust score
  const gt = num(info.gt_score)
  if (gt !== undefined) {
    add(
      gt < 40
        ? {
            id: 'gt',
            title: 'Low trust score',
            status: 'bad',
            detail: `GeckoTerminal score ${gt.toFixed(0)}/100.`,
            weight: 0.2,
          }
        : gt < 60
          ? {
              id: 'gt',
              title: 'Average trust score',
              status: 'warn',
              detail: `GeckoTerminal score ${gt.toFixed(0)}/100.`,
              weight: 0.1,
            }
          : {
              id: 'gt',
              title: 'Good trust score',
              status: 'good',
              detail: `GeckoTerminal score ${gt.toFixed(0)}/100.`,
              weight: 0.1,
            },
    )
  }

  // --- score: start at 100, each failed check takes its weight ------------
  const penalty = checks.reduce(
    (s, c) =>
      s +
      (c.status === 'bad' ? c.weight : c.status === 'warn' ? c.weight / 2 : c.status === 'unknown' ? c.weight / 4 : 0),
    0,
  )
  // Capped at 95: a memecoin with clean data is still a memecoin.
  const score = Math.max(0, Math.min(95, Math.round(100 * (1 - Math.min(1, penalty)))))
  const bad = checks.filter((c) => c.status === 'bad')
  const thinAndNew =
    checks.some((c) => c.id === 'liquidity' && c.status === 'bad') &&
    checks.some((c) => c.id === 'age' && c.status !== 'good')
  // Nothing under a day old is "OK": there is not enough history to say so.
  const tooYoung =
    checks.some((c) => c.id === 'age' && c.status === 'bad') ||
    checks.some((c) => c.id === 'age' && c.title === 'Brand new')
  // "OK" needs proof: unknown mint or freeze authority means we can't say it's safe.
  const unverified = checks.some((c) => (c.id === 'mint' || c.id === 'freeze') && c.status === 'unknown')
  const verdict: Verdict =
    bad.length >= 2 || score < 45 || thinAndNew
      ? 'danger'
      : bad.length === 1 || score < 75 || tooYoung || unverified
        ? 'careful'
        : 'ok'
  const headline =
    verdict === 'danger'
      ? `Don’t ape: ${
          [...new Set([...bad, ...(thinAndNew ? checks.filter((c) => c.id === 'age') : [])])]
            .map((c) => c.title.toLowerCase())
            .slice(0, 2)
            .join(', ') || 'too many red flags'
        }.`
      : verdict === 'careful'
        ? `Careful: ${
            bad[0]?.title.toLowerCase() ??
            [...checks]
              .filter((c) => c.status === 'warn')
              .sort((a, b) => b.weight - a.weight)
              .map((c) => c.title.toLowerCase())
              .slice(0, 2)
              .join(', ') ??
            'some warnings'
          }${unverified && !bad.length ? '; mint and freeze authority unverified' : ''}.`
        : 'No red flags found. Still: only risk what you can lose.'

  const tokenIncluded = report.pools?.included?.find((t) => t.attributes?.address === report.mint)?.attributes
  const closes = (report.ohlcv?.data?.attributes?.ohlcv_list ?? [])
    .map((r) => r[4])
    .filter((v) => Number.isFinite(v))
    .reverse()

  return {
    name: info.name ?? tokenIncluded?.name ?? 'Unknown token',
    symbol: info.symbol ?? tokenIncluded?.symbol ?? '?',
    image: info.image_url && info.image_url !== 'missing.png' ? info.image_url : tokenIncluded?.image_url,
    priceUsd: num(main?.base_token_price_usd),
    change1h,
    change24h,
    liquidityUsd,
    mainPool: main
      ? { name: main.name ?? '', address: main.address ?? '', reserveUsd: mainReserve, createdAt: main.pool_created_at }
      : undefined,
    score,
    verdict,
    headline,
    checks: checks.sort((a, b) => rank(a.status) - rank(b.status)),
    sellImpact,
    gtScore: gt,
    holdersCount,
    top10Pct: top10,
    sparkline: closes,
    source: report.source,
  }
}

const rank = (s: CheckStatus) => ({ bad: 0, warn: 1, unknown: 2, good: 3 })[s]
