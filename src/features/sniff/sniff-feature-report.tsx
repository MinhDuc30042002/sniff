import Ionicons from '@expo/vector-icons/Ionicons'
import { type SolanaClusterId, useMobileWallet } from '@wallet-ui/react-native-kit'
import { router } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Spinner } from 'heroui-native/spinner'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert, Linking, Pressable, Share, Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { usePoolMint, useTokenSniff } from '@/features/sniff/data-access/use-sniff'
import {
  useIsMainnet,
  useRecordVerdict,
  useSignVerdict,
  useSwap,
  useSwapQuote,
  useTokenDecimals,
  WSOL,
} from '@/features/sniff/data-access/use-sniff-wallet'
import {
  SniffUiAttribution,
  SniffUiCheckRow,
  SniffUiSparkline,
  SniffUiStat,
  SniffUiTokenAvatar,
  SniffUiVerdictBadge,
  VERDICT_STYLE,
} from '@/features/sniff/ui/sniff-ui-parts'
import { fmtUsd, type SniffResult } from '@/features/sniff/util/sniff-risk'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'

export function SniffFeatureReport({ mint: mintParam, pool }: { mint?: string; pool?: string }) {
  const poolMint = usePoolMint(pool)
  const mint = mintParam ?? poolMint.data?.mint
  const query = useTokenSniff(mint)

  if (poolMint.isError) return <SniffReportMessage icon="search-outline" text="That pool isn’t on Coingecko yet." />
  if (!mint || query.isPending) {
    return (
      <ShellUiPage centered>
        <View className="items-center gap-3">
          <Spinner size="lg" />
          <Text className="text-neutral-500">Sniffing {mint ? `${mint.slice(0, 4)}…${mint.slice(-4)}` : 'pool'}…</Text>
        </View>
      </ShellUiPage>
    )
  }
  if (query.isError)
    return (
      <SniffReportMessage
        icon="cloud-offline-outline"
        retry={() => void query.refetch()}
        text={`${query.error.message} If this is a wallet rather than a token, Sniff can check its bag instead.`}
        wallet={mint}
      />
    )

  return <SniffReport mint={mint} result={query.data.result} />
}

function SniffReportMessage({
  icon,
  text,
  retry,
  wallet,
}: {
  icon: keyof typeof Ionicons.glyphMap
  text: string
  retry?: () => void
  wallet?: string
}) {
  return (
    <ShellUiPage centered>
      <View className="items-center gap-3 px-6">
        <Ionicons color="#9CA3AF" name={icon} size={40} />
        <Text className="text-center text-base text-neutral-600 dark:text-neutral-300">{text}</Text>
        {wallet ? (
          <Button onPress={() => router.replace({ params: { owner: wallet }, pathname: '/bag/[owner]' })}>
            <Ionicons color="white" name="medkit-outline" size={18} />
            <Button.Label>Check this wallet’s bag</Button.Label>
          </Button>
        ) : null}
        {retry ? (
          <Button onPress={retry} variant="outline">
            <Button.Label>Try again</Button.Label>
          </Button>
        ) : null}
      </View>
    </ShellUiPage>
  )
}

function SniffReport({ mint, result }: { mint: string; result: SniffResult }) {
  const v = VERDICT_STYLE[result.verdict]
  const change = result.change24h ?? result.change1h
  return (
    <ShellUiPage>
      <Card className="gap-3 p-4">
        <View className="flex-row items-center gap-3">
          <SniffUiTokenAvatar image={result.image} symbol={result.symbol} />
          <View className="flex-1">
            <Text className="text-xl font-bold text-neutral-900 dark:text-white" numberOfLines={1}>
              {result.name}
            </Text>
            <Text className="text-sm text-neutral-500">
              {ticker(result.symbol)}
              {result.priceUsd !== undefined ? `  ·  $${formatPrice(result.priceUsd)}` : ''}
              {change !== undefined ? (
                <Text
                  style={{ color: change >= 0 ? '#22C55E' : '#EF4444' }}
                >{`  ${change >= 0 ? '+' : ''}${change.toFixed(1)}% 24h`}</Text>
              ) : null}
            </Text>
          </View>
        </View>
        <View className="items-start gap-2 rounded-2xl p-3" style={{ backgroundColor: `${v.color}1F` }}>
          <SniffUiVerdictBadge score={result.score} verdict={result.verdict} />
          <Text className="text-lg font-semibold leading-6 text-neutral-900 dark:text-white">{result.headline}</Text>
        </View>
        <SniffUiSparkline color={v.color} values={result.sparkline} />
      </Card>

      <View className="flex-row gap-2">
        <SniffUiStat label="Liquidity" value={fmtUsd(result.liquidityUsd)} />
        <SniffUiStat label="Holders" value={result.holdersCount ? compact(result.holdersCount) : '—'} />
        <SniffUiStat
          label="Top 10 own"
          tone={(result.top10Pct ?? 0) > 50 ? '#EF4444' : undefined}
          value={result.top10Pct !== undefined ? `${result.top10Pct.toFixed(0)}%` : '—'}
        />
      </View>

      <Card className="gap-1 p-4">
        <Text className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
          If you sell into the main pool
        </Text>
        <View className="flex-row gap-4 pt-1">
          {result.sellImpact.map((s) => (
            <Text className="text-base text-neutral-900 dark:text-white" key={s.usd}>
              {fmtUsd(s.usd)} →{' '}
              <Text style={{ color: s.pct > 10 ? '#EF4444' : s.pct > 3 ? '#F59E0B' : '#22C55E' }}>
                −{s.pct.toFixed(1)}%
              </Text>
            </Text>
          ))}
        </View>
      </Card>

      <Card className="px-4 py-2">
        {result.checks.map((c) => (
          <SniffUiCheckRow check={c} key={c.id} />
        ))}
      </Card>

      <SniffBuyCard mint={mint} result={result} />
      <SniffProofCard mint={mint} result={result} />

      <View className="flex-row gap-2">
        <Button className="flex-1" onPress={() => void shareReport(mint, result)} variant="secondary">
          <Ionicons color="#208AEF" name="share-social-outline" size={18} />
          <Button.Label>Warn a friend</Button.Label>
        </Button>
        <Button
          className="flex-1"
          onPress={() => void Linking.openURL(`https://www.geckoterminal.com/solana/tokens/${mint}`)}
          variant="outline"
        >
          <Ionicons color="#208AEF" name="open-outline" size={18} />
          <Button.Label>Chart</Button.Label>
        </Button>
      </View>
      <SniffUiAttribution source={result.source} />
    </ShellUiPage>
  )
}

const AMOUNTS = [0.01, 0.05, 0.1]

function SniffBuyCard({ mint, result }: { mint: string; result: SniffResult }) {
  const isMainnet = useIsMainnet()
  const { setCluster } = useAppCluster()
  const decimals = useTokenDecimals(isMainnet ? mint : undefined)
  const [sol, setSol] = useState(AMOUNTS[0])
  const quote = useSwapQuote(
    isMainnet ? { inputMint: WSOL, outputMint: mint, amount: BigInt(Math.round(sol * 1e9)) } : undefined,
  )
  const swap = useSwap()
  const wallet = useMobileWallet()

  const buy = () => {
    if (!quote.data) return
    const go = () =>
      swap.mutate(quote.data, {
        onSuccess: (sig) =>
          Alert.alert('Bought', `Swap sent.\n${sig.slice(0, 20)}…`, [
            { text: 'View', onPress: () => void Linking.openURL(`https://solscan.io/tx/${sig}`) },
            { text: 'OK' },
          ]),
        onError: (e) => Alert.alert('Swap failed', e.message),
      })
    if (result.verdict === 'danger') {
      Alert.alert('Sniff says DANGER', `${result.headline}\n\nBuy anyway?`, [
        { style: 'cancel', text: 'No, keep my SOL' },
        { onPress: go, style: 'destructive', text: 'Buy anyway' },
      ])
    } else go()
  }

  const outUi = quote.data ? Number(quote.data.outAmount) : undefined
  const impact = quote.data ? Number(quote.data.priceImpactPct) * 100 : undefined

  return (
    <Card className="gap-3 p-4">
      <View className="flex-row items-center gap-2">
        <Ionicons color="#208AEF" name="flash-outline" size={20} />
        <Card.Title className="flex-1 text-lg font-bold">Buy with Jupiter</Card.Title>
      </View>
      {!isMainnet ? (
        <View className="gap-2">
          <Text className="text-sm text-neutral-600 dark:text-neutral-400">
            Tokens trade on mainnet. Switch the network to mainnet to get a live quote and buy through your wallet.
          </Text>
          <Button onPress={() => setCluster('solana:mainnet' as SolanaClusterId)} size="sm" variant="outline">
            <Button.Label>Switch to mainnet</Button.Label>
          </Button>
        </View>
      ) : (
        <>
          <View className="flex-row gap-2">
            {AMOUNTS.map((a) => (
              <Pressable
                className={`flex-1 items-center rounded-xl border py-2 ${a === sol ? 'border-[#208AEF] bg-[#208AEF]/10' : 'border-neutral-300 dark:border-neutral-700'}`}
                key={a}
                onPress={() => setSol(a)}
              >
                <Text className="font-semibold text-neutral-900 dark:text-white">{a} SOL</Text>
              </Pressable>
            ))}
          </View>
          <Text className="text-sm text-neutral-600 dark:text-neutral-400">
            {quote.isPending
              ? 'Getting a quote…'
              : quote.isError
                ? quote.error.message
                : `≈ ${compact(outUi! / 10 ** (decimals.data ?? 6))} ${result.symbol} · price impact ${impact!.toFixed(2)}% · via ${quote
                    .data!.routePlan.map((r) => r.swapInfo.label)
                    .filter(Boolean)
                    .slice(0, 2)
                    .join(' + ')}`}
          </Text>
          {wallet.account ? (
            <Button
              isDisabled={!quote.data || swap.isPending}
              onPress={buy}
              variant={result.verdict === 'danger' ? 'danger' : 'primary'}
            >
              {swap.isPending ? <Spinner size="sm" /> : null}
              <Button.Label>
                {result.verdict === 'danger' ? 'Buy anyway' : `Buy ${sol} SOL of ${result.symbol}`}
              </Button.Label>
            </Button>
          ) : (
            <SniffConnectButton />
          )}
        </>
      )}
    </Card>
  )
}

function SniffProofCard({ mint, result }: { mint: string; result: SniffResult }) {
  const sign = useSignVerdict()
  const record = useRecordVerdict()
  const wallet = useMobileWallet()
  const { cluster } = useAppCluster()
  const isMainnet = cluster.id === 'solana:mainnet'
  const short = (v: string) => `${v.slice(0, 6)}…${v.slice(-6)}`
  const explorer = (sig: string) =>
    `https://explorer.solana.com/tx/${sig}${isMainnet ? '' : `?cluster=${cluster.id.replace('solana:', '')}`}`
  const noSol = /not enough sol/i.test(record.error?.message ?? '')

  return (
    <Card className="gap-2 p-4">
      <View className="flex-row items-center gap-2">
        <Ionicons color="#208AEF" name="ribbon-outline" size={20} />
        <Card.Title className="flex-1 text-lg font-bold">Sign your sniff</Card.Title>
      </View>
      <Text className="text-sm text-neutral-600 dark:text-neutral-400">
        Your wallet signs this verdict, so anyone can check you looked at {result.symbol} before you traded it. Free, no
        SOL needed.
      </Text>
      {wallet.account ? (
        <Button isDisabled={sign.isPending} onPress={() => sign.mutate({ mint, result })} variant="outline">
          {sign.isPending ? <Spinner size="sm" /> : null}
          <Button.Label>Sign with wallet</Button.Label>
        </Button>
      ) : (
        <SniffConnectButton />
      )}
      {sign.error ? <Text className="text-sm text-red-500">{sign.error.message}</Text> : null}
      {sign.data ? (
        <View className="gap-2 rounded-2xl bg-green-500/10 p-3">
          <Text className="text-sm font-semibold text-green-500">
            {sign.data.verified ? '✓ Signed and verified' : 'Signed'} by {short(sign.data.signer)}
          </Text>
          <Text className="font-mono text-xs text-neutral-600 dark:text-neutral-400">
            {sign.data.text}
            {'\n'}sig {short(sign.data.signature)}
          </Text>
          <View className="flex-row gap-2">
            <Button
              className="flex-1"
              onPress={() =>
                void Share.share({
                  message: `${sign.data.text}\nSigner: ${sign.data.signer}\nSignature: ${sign.data.signature}`,
                })
              }
              size="sm"
              variant="secondary"
            >
              <Button.Label>Share proof</Button.Label>
            </Button>
            <Button
              className="flex-1"
              isDisabled={record.isPending}
              onPress={() => record.mutate({ mint, result })}
              size="sm"
              variant="outline"
            >
              {record.isPending ? <Spinner size="sm" /> : null}
              <Button.Label>Put on {cluster.label}</Button.Label>
            </Button>
          </View>
          {record.data ? (
            <Pressable onPress={() => void Linking.openURL(explorer(record.data))}>
              <Text className="text-sm text-green-500">Memo transaction sent · view on explorer ›</Text>
            </Pressable>
          ) : null}
          {noSol ? (
            <Pressable onPress={() => void Linking.openURL('https://faucet.solana.com')}>
              <Text className="text-sm text-neutral-600 dark:text-neutral-400">
                The on-chain copy needs a little {cluster.label} SOL for the fee.
                {isMainnet ? '' : ' Get free test SOL at faucet.solana.com ›'}
              </Text>
            </Pressable>
          ) : record.error ? (
            <Text className="text-sm text-red-500">{record.error.message}</Text>
          ) : null}
        </View>
      ) : null}
    </Card>
  )
}

async function shareReport(mint: string, r: SniffResult) {
  const bad = r.checks.filter((c) => c.status !== 'good').slice(0, 3)
  await Share.share({
    message: [
      `${r.name} (${ticker(r.symbol)}): ${VERDICT_STYLE[r.verdict].label} ${r.score}/100 on Sniff`,
      r.headline,
      ...bad.map((c) => `• ${c.title}: ${c.detail}`),
      `sniff://token/${mint}`,
      'Data provided by CoinGecko',
    ].join('\n'),
  })
}

function compact(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`
  return n.toFixed(n >= 10 ? 0 : 2)
}

function formatPrice(p: number): string {
  if (p >= 1) return p.toFixed(2)
  const digits = Math.min(10, Math.max(2, -Math.floor(Math.log10(p)) + 2))
  return p.toFixed(digits)
}

/** `$BONK`, without doubling the dollar for tokens named `$up`. */
function ticker(symbol: string): string {
  return symbol.startsWith('$') ? symbol : `$${symbol}`
}

/** Step one of every wallet action: its own tap, its own wallet session. */
function SniffConnectButton() {
  const wallet = useMobileWallet()
  const connect = useMutation({ mutationFn: () => wallet.connect() })
  return (
    <View className="gap-1">
      <Button isDisabled={connect.isPending} onPress={() => connect.mutate()}>
        {connect.isPending ? <Spinner size="sm" /> : <Ionicons color="white" name="wallet-outline" size={18} />}
        <Button.Label>Connect wallet</Button.Label>
      </Button>
      {connect.error ? <Text className="text-sm text-red-500">{connect.error.message}</Text> : null}
    </View>
  )
}
