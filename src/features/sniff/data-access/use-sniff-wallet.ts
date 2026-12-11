import {
  address as toAddress,
  getBase58Decoder,
  getPublicKeyFromAddress,
  type Address,
  type SignatureBytes,
  verifySignature,
} from '@solana/kit'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { sniffApi } from '@/features/sniff/data-access/sniff-api'
import { jupQuote, jupSwapTransaction, WSOL, type JupQuote } from '@/features/sniff/data-access/sniff-jupiter'
import type { SniffResult } from '@/features/sniff/util/sniff-risk'
import { mainnetRpc } from '@/features/wallet/data-access/mainnet-rpc'
import { executeWalletSignAndSendTransaction } from '@/features/wallet/util/execute-wallet-sign-and-send-transaction'

const TOKEN_PROGRAMS = [
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
] as const

/**
 * Connecting and signing are two separate wallet sessions. Opening the second while the
 * wallet is still closing the first gets "association cancelled", so the UI connects first
 * (its own tap) and every action here expects a connected account.
 */
function requireAccount<T>(account: T | undefined): T {
  if (!account) throw new Error('Connect your wallet first.')
  return account
}

export function useIsMainnet() {
  const { cluster } = useAppCluster()
  return cluster.id === 'solana:mainnet'
}

/** Quote first, so the person sees what they get (and what it costs to get out) before the wallet opens. */
export function useSwapQuote(params: { inputMint: string; outputMint: string; amount: bigint } | undefined) {
  return useQuery({
    enabled: !!params && params.amount > 0n,
    queryKey: ['sniff', 'quote', params?.inputMint, params?.outputMint, params?.amount.toString()],
    queryFn: () => jupQuote(params!),
    refetchInterval: 15_000,
    staleTime: 10_000,
  })
}

/** Signs a Jupiter swap with Mobile Wallet Adapter and sends it (mainnet). */
export function useSwap() {
  const wallet = useMobileWallet()
  return useMutation({
    mutationFn: async (quote: JupQuote) => {
      const account = requireAccount(wallet.account)
      const tx = await jupSwapTransaction(quote, account.address)
      const { context } = await mainnetRpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
      const signature = await wallet.signAndSendTransaction(tx, context.slot)
      return typeof signature === 'string' ? signature : getBase58Decoder().decode(signature as Uint8Array)
    },
  })
}

/**
 * Writes the verdict to the chain as a memo, signed by the person's wallet:
 * a receipt that they checked before they bought, readable by anyone.
 * Runs on whatever cluster the app is set to (devnet by default).
 */
export function useRecordVerdict() {
  const wallet = useMobileWallet()
  const { client } = useAppCluster()
  return useMutation({
    mutationFn: async ({ mint, result }: { mint: string; result: SniffResult }) => {
      const account = requireAccount(wallet.account)
      const memo = `sniff:v1 ${mint} ${result.symbol} ${result.verdict} ${result.score}/100 ${result.checks
        .filter((c) => c.status === 'bad')
        .map((c) => c.id)
        .join(',')}`.trim()
      return executeWalletSignAndSendTransaction({
        account,
        client,
        getTransactionSigner: wallet.getTransactionSigner,
        text: memo,
      })
    },
  })
}

/** The exact text a wallet signs: readable by a person, checkable by anyone with the signer's address. */
export function verdictMessage(mint: string, r: SniffResult, at = new Date()): string {
  const flags = r.checks.filter((c) => c.status === 'bad').map((c) => c.title.toLowerCase())
  return [
    'Sniff verdict',
    `Token: ${mint} (${r.symbol})`,
    `Verdict: ${r.verdict.toUpperCase()} ${r.score}/100`,
    `Red flags: ${flags.length ? flags.join(', ') : 'none'}`,
    `Checked: ${at.toISOString().slice(0, 16)}Z`,
    'Data: CoinGecko',
  ].join('\n')
}

/**
 * Signs the verdict with Mobile Wallet Adapter (sign_messages). Costs nothing and
 * needs no SOL, so it works with any wallet, including Fake Wallet's fresh keys.
 * The signature is verified on the phone before it is shown.
 */
export function useSignVerdict() {
  const wallet = useMobileWallet()
  return useMutation({
    mutationFn: async ({ mint, result }: { mint: string; result: SniffResult }) => {
      const account = requireAccount(wallet.account)
      const text = verdictMessage(mint, result)
      const message = new TextEncoder().encode(text)
      const signed = await wallet.signMessages(message)
      // Wallets return the message with the 64-byte ed25519 signature appended.
      const signature = (signed.length === 64 ? signed : signed.slice(signed.length - 64)) as SignatureBytes
      let verified = false
      try {
        verified = await verifySignature(await getPublicKeyFromAddress(account.address), signature, message)
      } catch {
        verified = false
      }
      return { text, signer: account.address as string, signature: getBase58Decoder().decode(signature), verified }
    },
  })
}

/** Jupiter quotes raw units: read the mint's decimals from mainnet once. */
export function useTokenDecimals(mint: string | undefined) {
  return useQuery({
    enabled: !!mint,
    queryKey: ['sniff', 'decimals', mint],
    queryFn: async () => (await mainnetRpc.getTokenSupply(toAddress(mint!)).send()).value.decimals,
    staleTime: Infinity,
  })
}

const PRICED_MAX = 90

export interface Holding {
  mint: string
  raw: bigint
  decimals: number
  uiAmount: number
  priceUsd?: number
  valueUsd?: number
}

/** Everything the connected wallet holds on mainnet, priced by Coingecko, biggest first. */
export function useHoldings(owner: Address | undefined) {
  return useQuery({
    enabled: !!owner,
    queryKey: ['sniff', 'holdings', owner],
    queryFn: async () => {
      const lists = await Promise.all(
        TOKEN_PROGRAMS.map((programId) =>
          mainnetRpc
            .getTokenAccountsByOwner(owner!, { programId: toAddress(programId) }, { encoding: 'jsonParsed' })
            .send(),
        ),
      )
      const byMint = new Map<string, Holding>()
      for (const { value } of lists) {
        for (const acc of value) {
          const info = (
            acc.account.data as {
              parsed?: {
                info?: { mint?: string; tokenAmount?: { amount: string; decimals: number; uiAmount: number | null } }
              }
            }
          ).parsed?.info
          const amt = info?.tokenAmount
          if (!info?.mint || !amt || amt.amount === '0') continue
          const prev = byMint.get(info.mint)
          const raw = BigInt(amt.amount) + (prev?.raw ?? 0n)
          byMint.set(info.mint, {
            mint: info.mint,
            raw,
            decimals: amt.decimals,
            uiAmount: Number(raw) / 10 ** amt.decimals,
          })
        }
      }
      const all = [...byMint.values()]
      // Airdrop-spammed wallets hold thousands of tokens: price the first 90 (3 calls), say so.
      const holdings = all.slice(0, PRICED_MAX)
      for (let i = 0; i < holdings.length; i += 30) {
        const chunk = holdings.slice(i, i + 30)
        const prices = await sniffApi.prices(chunk.map((h) => h.mint)).catch(() => undefined)
        const p = prices?.data?.attributes?.token_prices ?? {}
        for (const h of chunk) {
          const price = Number(p[h.mint])
          if (Number.isFinite(price)) {
            h.priceUsd = price
            h.valueUsd = price * h.uiAmount
          }
        }
      }
      return { list: holdings.sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1)), total: all.length }
    },
    staleTime: 30_000,
  })
}

export { WSOL }
