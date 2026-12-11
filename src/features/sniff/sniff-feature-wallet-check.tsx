import Ionicons from '@expo/vector-icons/Ionicons'
import { useQueries } from '@tanstack/react-query'
import type { Address } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Spinner } from 'heroui-native/spinner'
import { Alert, Linking, Pressable, Text, View } from 'react-native'

import { sniffApi } from '@/features/sniff/data-access/sniff-api'
import { useHoldings, useSwap, type Holding, WSOL } from '@/features/sniff/data-access/use-sniff-wallet'
import { jupQuote } from '@/features/sniff/data-access/sniff-jupiter'
import { openTarget } from '@/features/sniff/sniff-feature-home'
import { SniffUiAttribution, SniffUiTokenAvatar, SniffUiVerdictBadge } from '@/features/sniff/ui/sniff-ui-parts'
import { fmtUsd, sniff, type SniffResult } from '@/features/sniff/util/sniff-risk'
import { useGetPrimarySkrDomain } from '@/features/wallet/data-access/use-get-primary-skr-domain'
import { useHasSeekerGenesisToken } from '@/features/wallet/data-access/use-has-seeker-genesis-token'

const CHECKED = 8

/** Sniffs everything already in the wallet: the bag you hold matters more than the one you're eyeing. */
export function SniffFeatureWalletCheck({ owner }: { owner: Address }) {
  const holdings = useHoldings(owner)
  const list = holdings.data?.list ?? []
  const total = holdings.data?.total ?? 0
  const top = list.slice(0, CHECKED)
  const reports = useQueries({
    queries: top.map((h) => ({
      queryKey: ['sniff', 'token', h.mint],
      queryFn: async () => {
        const report = await sniffApi.token(h.mint)
        return { report, result: sniff(report) }
      },
      staleTime: 60_000,
    })),
  })
  const scored = top.map((h, i) => ({ holding: h, result: reports[i]?.data?.result }))
  const risky = scored.filter((s) => s.result && s.result.verdict !== 'ok')
  const riskyUsd = risky.reduce((sum, s) => sum + (s.holding.valueUsd ?? 0), 0)

  return (
    <Card className="gap-3 p-4">
      <View className="flex-row items-center gap-2">
        <Ionicons color="#208AEF" name="medkit-outline" size={20} />
        <Card.Title className="flex-1 text-lg font-bold">Bag check</Card.Title>
        <Pressable accessibilityLabel="Refresh" onPress={() => void holdings.refetch()}>
          <Ionicons color="#208AEF" name="refresh-outline" size={20} />
        </Pressable>
      </View>
      <SeekerLine owner={owner} />
      {holdings.isPending ? <Spinner /> : null}
      {holdings.isError ? (
        <Text className="text-sm text-neutral-500">Couldn’t read your tokens: {holdings.error.message}</Text>
      ) : null}
      {holdings.data && !list.length ? (
        <Text className="text-sm text-neutral-500">
          No tokens in this wallet on mainnet. Sniff a token from the Sniff tab instead.
        </Text>
      ) : null}
      {risky.length ? (
        <View className="rounded-2xl bg-red-500/10 p-3">
          <Text className="font-semibold text-red-500">
            {risky.length} of {scored.length} tokens have red flags{riskyUsd ? ` (${fmtUsd(riskyUsd)} at risk)` : ''}.
          </Text>
        </View>
      ) : null}
      {scored.map(({ holding, result }) => (
        <HoldingRow holding={holding} key={holding.mint} owner={owner} result={result} />
      ))}
      {total > CHECKED ? (
        <Text className="text-xs text-neutral-500">
          Scored the {CHECKED} biggest of {total > list.length ? `${list.length} priced` : total} tokens
          {total > list.length ? ` (this wallet holds ${total.toLocaleString('en-US')})` : ''}.
        </Text>
      ) : null}
      <SniffUiAttribution />
    </Card>
  )
}

function SeekerLine({ owner }: { owner: Address }) {
  const genesis = useHasSeekerGenesisToken(owner)
  const domain = useGetPrimarySkrDomain(owner)
  const label = domain.data
  if (!genesis.data && !label) return null
  return (
    <View className="flex-row items-center gap-2 rounded-2xl bg-[#208AEF]/10 px-3 py-2">
      <Ionicons color="#208AEF" name="phone-portrait-outline" size={16} />
      <Text className="flex-1 text-sm text-neutral-800 dark:text-neutral-200">
        {label ? `${label} · ` : ''}
        {genesis.data ? 'Seeker Genesis holder' : 'Seeker user'}
      </Text>
    </View>
  )
}

function HoldingRow({ holding, owner, result }: { holding: Holding; owner: Address; result?: SniffResult }) {
  const swap = useSwap()
  const wallet = useMobileWallet()
  const isMine = wallet.account?.address === owner

  const sellAll = async () => {
    try {
      const quote = await jupQuote({ inputMint: holding.mint, outputMint: WSOL, amount: holding.raw, slippageBps: 500 })
      const sol = Number(quote.outAmount) / 1e9
      Alert.alert(
        `Sell all ${result?.symbol ?? 'tokens'}?`,
        `You’d get ≈ ${sol.toFixed(4)} SOL (price impact ${(Number(quote.priceImpactPct) * 100).toFixed(1)}%).`,
        [
          { style: 'cancel', text: 'Keep' },
          {
            onPress: () =>
              swap.mutate(quote, {
                onError: (e) => Alert.alert('Sell failed', e.message),
                onSuccess: (sig) =>
                  Alert.alert('Sold', 'Swap sent.', [
                    { onPress: () => void Linking.openURL(`https://solscan.io/tx/${sig}`), text: 'View' },
                    { text: 'OK' },
                  ]),
              }),
            style: 'destructive',
            text: 'Sell to SOL',
          },
        ],
      )
    } catch (e) {
      Alert.alert('No way out', (e as Error).message)
    }
  }

  return (
    <View className="gap-2 rounded-2xl bg-neutral-100 p-3 dark:bg-neutral-900">
      <Pressable
        className="flex-row items-center gap-3"
        onPress={() => openTarget({ kind: 'token', mint: holding.mint })}
      >
        <SniffUiTokenAvatar image={result?.image} size={36} symbol={result?.symbol ?? '?'} />
        <View className="flex-1">
          <Text className="font-semibold text-neutral-900 dark:text-white" numberOfLines={1}>
            {result?.name ?? `${holding.mint.slice(0, 4)}…${holding.mint.slice(-4)}`}
          </Text>
          <Text className="text-xs text-neutral-500">
            {holding.uiAmount.toLocaleString('en-US', { maximumFractionDigits: 2 })} {result?.symbol ?? ''}
            {holding.valueUsd !== undefined ? ` · ${fmtUsd(holding.valueUsd)}` : ''}
          </Text>
        </View>
        {result ? <SniffUiVerdictBadge compact score={result.score} verdict={result.verdict} /> : <Spinner size="sm" />}
      </Pressable>
      {result && result.verdict !== 'ok' ? (
        <View className="flex-row items-center gap-2">
          <Text className="flex-1 text-xs text-neutral-600 dark:text-neutral-400" numberOfLines={2}>
            {result.headline}
          </Text>
          {isMine ? (
            <Button isDisabled={swap.isPending} onPress={() => void sellAll()} size="sm" variant="danger-soft">
              <Button.Label>Sell</Button.Label>
            </Button>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}
