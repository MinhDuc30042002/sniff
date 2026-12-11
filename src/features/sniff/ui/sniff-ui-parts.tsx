import Ionicons from '@expo/vector-icons/Ionicons'
import { useState } from 'react'
import { Image, Linking, Pressable, Text, View } from 'react-native'
import Svg, { Polyline } from 'react-native-svg'

import type { CheckStatus, SniffCheck, Verdict } from '@/features/sniff/util/sniff-risk'

export const VERDICT_STYLE: Record<
  Verdict,
  { color: string; bg: string; label: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  danger: { color: '#EF4444', bg: 'bg-red-500/15', label: 'DANGER', icon: 'skull-outline' },
  careful: { color: '#F59E0B', bg: 'bg-amber-500/15', label: 'CAREFUL', icon: 'warning-outline' },
  ok: { color: '#22C55E', bg: 'bg-green-500/15', label: 'LOOKS OK', icon: 'shield-checkmark-outline' },
}

const CHECK_ICON: Record<CheckStatus, { name: keyof typeof Ionicons.glyphMap; color: string }> = {
  bad: { name: 'close-circle', color: '#EF4444' },
  warn: { name: 'alert-circle', color: '#F59E0B' },
  unknown: { name: 'help-circle', color: '#9CA3AF' },
  good: { name: 'checkmark-circle', color: '#22C55E' },
}

export function SniffUiTokenAvatar({ image, symbol, size = 44 }: { image?: string; symbol: string; size?: number }) {
  // Fresh launches often point at images that never load (or never fail): the ticker sits
  // underneath and the image covers it only once it actually arrives.
  const [loaded, setLoaded] = useState(false)
  return (
    <View
      className="items-center justify-center overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800"
      style={{ width: size, height: size }}
    >
      <Text className="font-bold text-neutral-700 dark:text-neutral-200" style={{ fontSize: size * 0.3 }}>
        {symbol.replace(/^\$/, '').slice(0, 3).toUpperCase()}
      </Text>
      {image ? (
        <Image
          onLoad={() => setLoaded(true)}
          source={{ uri: image }}
          style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, opacity: loaded ? 1 : 0 }}
        />
      ) : null}
    </View>
  )
}

export function SniffUiVerdictBadge({
  verdict,
  score,
  compact,
}: {
  verdict: Verdict
  score: number
  compact?: boolean
}) {
  const s = VERDICT_STYLE[verdict]
  return (
    <View className={`flex-row items-center gap-1 rounded-full px-2.5 py-1 ${s.bg}`}>
      <Ionicons color={s.color} name={s.icon} size={compact ? 14 : 16} />
      <Text className="font-bold" style={{ color: s.color, fontSize: compact ? 12 : 14 }}>
        {compact ? score : `${s.label} · ${score}/100`}
      </Text>
    </View>
  )
}

export function SniffUiCheckRow({ check }: { check: SniffCheck }) {
  const icon = CHECK_ICON[check.status]
  return (
    <View className="flex-row gap-3 py-2.5">
      <Ionicons color={icon.color} name={icon.name} size={22} style={{ marginTop: 1 }} />
      <View className="flex-1 gap-0.5">
        <Text className="text-base font-semibold text-neutral-900 dark:text-white">{check.title}</Text>
        <Text className="text-sm leading-5 text-neutral-600 dark:text-neutral-400">{check.detail}</Text>
      </View>
    </View>
  )
}

export function SniffUiSparkline({ values, color, height = 56 }: { values: number[]; color: string; height?: number }) {
  if (values.length < 2) return null
  const width = 300
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const points = values
    .map(
      (v, i) =>
        `${((i / (values.length - 1)) * width).toFixed(1)},${(height - 4 - ((v - min) / span) * (height - 8)).toFixed(1)}`,
    )
    .join(' ')
  return (
    <Svg height={height} preserveAspectRatio="none" viewBox={`0 0 ${width} ${height}`} width="100%">
      <Polyline fill="none" points={points} stroke={color} strokeLinejoin="round" strokeWidth={2.5} />
    </Svg>
  )
}

/** Coingecko attribution, required wherever its data is shown. */
export function SniffUiAttribution({ source }: { source?: string }) {
  return (
    <Pressable
      accessibilityRole="link"
      className="flex-row items-center justify-center gap-1.5 py-2"
      onPress={() => void Linking.openURL('https://www.coingecko.com/en/api')}
    >
      <Ionicons color="#8DC63F" name="leaf" size={14} />
      <Text className="text-xs text-neutral-500 dark:text-neutral-400">
        Data provided by <Text className="font-semibold text-[#8DC63F]">CoinGecko</Text>
        {source === 'geckoterminal-public' ? ' (GeckoTerminal public API)' : ''}
      </Text>
    </Pressable>
  )
}

export function SniffUiStat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View className="flex-1 gap-0.5 rounded-2xl bg-neutral-100 px-3 py-2.5 dark:bg-neutral-900">
      <Text className="text-xs uppercase tracking-wide text-neutral-500">{label}</Text>
      <Text className="text-base font-bold text-neutral-900 dark:text-white" style={tone ? { color: tone } : undefined}>
        {value}
      </Text>
    </View>
  )
}
