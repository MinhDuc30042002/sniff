/**
 * Finds the token a person means in whatever they pasted, scanned or shared:
 * a bare mint, a `solana:` URI, or a link from the places tokens get shilled
 * (pump.fun, Dexscreener, Birdeye, Solscan, Jupiter, GeckoTerminal, Coingecko).
 */

const BASE58 = '[1-9A-HJ-NP-Za-km-z]{32,44}'
const MINT = new RegExp(`^${BASE58}$`)
const ANY = new RegExp(`(?:^|[^1-9A-HJ-NP-Za-km-z])(${BASE58})(?![1-9A-HJ-NP-Za-km-z])`, 'g')

/** Mints that are almost never what someone wants to sniff (quote tokens). */
const QUOTES = new Set([
  'So11111111111111111111111111111111111111112', // wSOL
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
])

export type ParsedTarget = { kind: 'token'; mint: string } | { kind: 'pool'; address: string }

const LINK_RULES: { host: RegExp; path: RegExp; kind: ParsedTarget['kind'] }[] = [
  { host: /(^|\.)pump\.fun$/, path: new RegExp(`/coin/(${BASE58})`), kind: 'token' },
  { host: /(^|\.)solscan\.io$/, path: new RegExp(`/(?:token|account)/(${BASE58})`), kind: 'token' },
  { host: /(^|\.)birdeye\.so$/, path: new RegExp(`/token/(${BASE58})`), kind: 'token' },
  { host: /(^|\.)jup\.ag$/, path: new RegExp(`(?:/tokens/|[?&-])(${BASE58})`), kind: 'token' },
  { host: /(^|\.)geckoterminal\.com$/, path: new RegExp(`/solana/pools/(${BASE58})`), kind: 'pool' },
  { host: /(^|\.)dexscreener\.com$/, path: new RegExp(`/solana/(${BASE58})`), kind: 'pool' },
]

export function isMint(text: string): boolean {
  return MINT.test(text.trim())
}

export function parseTarget(input: string | null | undefined): ParsedTarget | undefined {
  const text = (input ?? '').trim()
  if (!text) return undefined
  if (MINT.test(text)) return { kind: 'token', mint: text }

  // solana:<address>?spl-token=<mint> (Solana Pay) -> the token being paid in
  const pay = text.match(new RegExp(`^solana:(${BASE58})(?:\\?(.*))?$`))
  if (pay) {
    const spl = new URLSearchParams(pay[2] ?? '').get('spl-token')
    if (spl && MINT.test(spl)) return { kind: 'token', mint: spl }
  }

  for (const url of text.match(/https?:\/\/[^\s<>"')]+/g) ?? []) {
    try {
      const u = new URL(url)
      for (const rule of LINK_RULES) {
        if (!rule.host.test(u.hostname)) continue
        const m = (u.pathname + u.search).match(rule.path)
        if (m && !QUOTES.has(m[1])) {
          return rule.kind === 'pool' ? { kind: 'pool', address: m[1] } : { kind: 'token', mint: m[1] }
        }
      }
    } catch {
      // not a URL after all
    }
  }

  // Last resort: the first address-looking word in a message ("CA: 7xKX...pump")
  for (const m of text.matchAll(ANY)) {
    if (!QUOTES.has(m[1])) return { kind: 'token', mint: m[1] }
  }
  return undefined
}
