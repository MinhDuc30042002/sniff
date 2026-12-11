import Ionicons from '@expo/vector-icons/Ionicons'
import * as Clipboard from 'expo-clipboard'
import { router } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Spinner } from 'heroui-native/spinner'
import { useState } from 'react'
import { Alert, Pressable, Text, TextInput, View } from 'react-native'

import { ageLabel, fmtUsd } from '@/features/sniff/util/sniff-risk'
import { parseTarget, type ParsedTarget } from '@/features/sniff/util/sniff-parse-address'
import { clearRecent, useFeed, useRecentScans } from '@/features/sniff/data-access/use-sniff'
import { SniffUiAttribution, SniffUiTokenAvatar, SniffUiVerdictBadge } from '@/features/sniff/ui/sniff-ui-parts'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'

export function openTarget(target: ParsedTarget) {
  if (target.kind === 'token') router.push({ params: { mint: target.mint }, pathname: '/token/[mint]' })
  else router.push({ params: { pool: target.address }, pathname: '/pool/[pool]' })
}

export function SniffFeatureHome() {
  const [text, setText] = useState('')
  const target = parseTarget(text)

  const sniffText = (value: string) => {
    const t = parseTarget(value)
    if (t) openTarget(t)
    else
      Alert.alert(
        'No token found',
        'Paste a Solana token address, or a pump.fun / Dexscreener / Birdeye / Solscan link.',
      )
  }

  return (
    <ShellUiPage>
      <View className="gap-1 pt-2">
        <Text className="text-3xl font-extrabold text-neutral-900 dark:text-white">Sniff before you ape.</Text>
        <Text className="text-base text-neutral-500">
          Scan, paste or share any Solana token. Get the red flags in five seconds, then buy from your wallet.
        </Text>
      </View>

      <Card className="gap-3 p-4">
        <View className="flex-row items-center gap-2 rounded-2xl border border-neutral-300 px-3 dark:border-neutral-700">
          <Ionicons color="#9CA3AF" name="search" size={18} />
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            className="flex-1 py-3 text-base text-neutral-900 dark:text-white"
            onChangeText={setText}
            onSubmitEditing={() => sniffText(text)}
            placeholder="Token address or link"
            placeholderTextColor="#9CA3AF"
            returnKeyType="search"
            value={text}
          />
          {text ? (
            <Pressable accessibilityLabel="Clear" onPress={() => setText('')}>
              <Ionicons color="#9CA3AF" name="close-circle" size={18} />
            </Pressable>
          ) : null}
        </View>
        <View className="flex-row gap-2">
          <Button className="flex-1" onPress={() => router.push('/scan')} variant="secondary">
            <Ionicons color="#208AEF" name="qr-code-outline" size={18} />
            <Button.Label>Scan QR</Button.Label>
          </Button>
          <Button
            className="flex-1"
            onPress={async () => {
              const clip = await Clipboard.getStringAsync()
              setText(clip)
              sniffText(clip)
            }}
            variant="secondary"
          >
            <Ionicons color="#208AEF" name="clipboard-outline" size={18} />
            <Button.Label>Paste</Button.Label>
          </Button>
        </View>
        <Button isDisabled={!target} onPress={() => sniffText(text)}>
          <Ionicons color="white" name="paw-outline" size={18} />
          <Button.Label>Sniff it</Button.Label>
        </Button>
      </Card>

      <SniffRecent />
      <SniffFeed />
      <SniffUiAttribution />
    </ShellUiPage>
  )
}

function SniffRecent() {
  const recent = useRecentScans()
  if (!recent.length) return null
  return (
    <View className="gap-2">
      <View className="flex-row items-center">
        <Text className="flex-1 text-lg font-bold text-neutral-900 dark:text-white">Recently sniffed</Text>
        <Pressable onPress={clearRecent}>
          <Text className="text-sm text-neutral-500">Clear</Text>
        </Pressable>
      </View>
      {recent.slice(0, 6).map((s) => (
        <Pressable
          className="flex-row items-center gap-3 rounded-2xl bg-neutral-100 p-3 dark:bg-neutral-900"
          key={s.mint}
          onPress={() => openTarget({ kind: 'token', mint: s.mint })}
        >
          <SniffUiTokenAvatar image={s.image} size={36} symbol={s.symbol} />
          <View className="flex-1">
            <Text className="font-semibold text-neutral-900 dark:text-white" numberOfLines={1}>
              {s.name}
            </Text>
            <Text className="text-xs text-neutral-500">{s.symbol.startsWith('$') ? s.symbol : `$${s.symbol}`}</Text>
          </View>
          <SniffUiVerdictBadge compact score={s.score} verdict={s.verdict} />
        </Pressable>
      ))}
    </View>
  )
}

function SniffFeed() {
  const [kind, setKind] = useState<'new' | 'trending'>('new')
  const feed = useFeed(kind)
  const now = feed.dataUpdatedAt
  return (
    <View className="gap-2">
      <View className="flex-row items-center gap-2">
        <Text className="flex-1 text-lg font-bold text-neutral-900 dark:text-white">
          {kind === 'new' ? 'Just launched' : 'Trending now'}
        </Text>
        {(['new', 'trending'] as const).map((k) => (
          <Pressable
            className={`rounded-full px-3 py-1 ${k === kind ? 'bg-[#208AEF]' : 'bg-neutral-200 dark:bg-neutral-800'}`}
            key={k}
            onPress={() => setKind(k)}
          >
            <Text className={k === kind ? 'font-semibold text-white' : 'text-neutral-600 dark:text-neutral-300'}>
              {k === 'new' ? 'New' : 'Hot'}
            </Text>
          </Pressable>
        ))}
      </View>
      {feed.isPending ? <Spinner /> : null}
      {feed.isError ? (
        <Text className="text-sm text-neutral-500">Couldn’t load the feed: {feed.error.message}</Text>
      ) : null}
      {feed.data?.map((p) => (
        <Pressable
          className="flex-row items-center gap-3 rounded-2xl bg-neutral-100 p-3 dark:bg-neutral-900"
          key={p.mint}
          onPress={() => openTarget({ kind: 'token', mint: p.mint })}
        >
          <SniffUiTokenAvatar image={p.image} size={36} symbol={p.symbol} />
          <View className="flex-1">
            <Text className="font-semibold text-neutral-900 dark:text-white" numberOfLines={1}>
              {p.name}
            </Text>
            <Text className="text-xs text-neutral-500">
              {ageLabel(p.createdAt, now) ?? '?'} old · {fmtUsd(p.reserveUsd)} liquidity · {p.buys1h}↑ {p.sells1h}↓
            </Text>
          </View>
          <Text className="font-semibold" style={{ color: p.change1h >= 0 ? '#22C55E' : '#EF4444' }}>
            {p.change1h >= 0 ? '+' : ''}
            {p.change1h.toFixed(0)}%
          </Text>
          <Ionicons color="#9CA3AF" name="chevron-forward" size={16} />
        </Pressable>
      ))}
    </View>
  )
}
