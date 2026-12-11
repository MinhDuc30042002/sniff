import { address as toAddress, createSolanaRpc, devnet, getBase58Decoder, lamports, type Address } from '@solana/kit'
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
      const account = wallet.account ?? (await wallet.connect())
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
      const account = wallet.account ?? (await wallet.connect())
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

/** Free test SOL for the memo fee on devnet/testnet, so anyone can try the signed flow. */
export function useDevnetAirdrop() {
  const { cluster } = useAppCluster()
  return useMutation({
    mutationFn: async (owner: Address) => {
      const rpc = createSolanaRpc(devnet(cluster.url))
      const sig = await rpc.requestAirdrop(owner, lamports(1_000_000_000n), { commitment: 'confirmed' }).send()
      for (let i = 0; i < 20; i++) {
        const { value } = await rpc.getSignatureStatuses([sig]).send()
        if (value[0]?.confirmationStatus === 'confirmed' || value[0]?.confirmationStatus === 'finalized') return sig
        await new Promise((r) => setTimeout(r, 1000))
      }
      return sig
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
      const holdings = [...byMint.values()]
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
      return holdings.sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1))
    },
    staleTime: 30_000,
  })
}

export { WSOL }
