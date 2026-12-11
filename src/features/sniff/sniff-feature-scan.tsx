import Ionicons from '@expo/vector-icons/Ionicons'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { router } from 'expo-router'
import { Button } from 'heroui-native/button'
import { useRef, useState } from 'react'
import { Text, View } from 'react-native'

import { openTarget } from '@/features/sniff/sniff-feature-home'
import { parseTarget } from '@/features/sniff/util/sniff-parse-address'

/** Point the camera at a token QR (a poster, a stream overlay, a friend's screen) and sniff it. */
export function SniffFeatureScan() {
  const [permission, requestPermission] = useCameraPermissions()
  const [hint, setHint] = useState('Point at a QR code with a token address or link')
  const handled = useRef(false)

  if (!permission) return <View className="flex-1 bg-black" />
  if (!permission.granted) {
    return (
      <View className="flex-1 items-center justify-center gap-4 bg-black px-8">
        <Ionicons color="white" name="camera-outline" size={48} />
        <Text className="text-center text-base text-white">
          Sniff needs the camera to read token QR codes. Nothing is recorded or uploaded.
        </Text>
        <Button onPress={() => void requestPermission()}>
          <Button.Label>Allow camera</Button.Label>
        </Button>
      </View>
    )
  }

  return (
    <View className="flex-1 bg-black">
      <CameraView
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        facing="back"
        onBarcodeScanned={({ data }) => {
          if (handled.current) return
          const target = parseTarget(data)
          if (!target) {
            setHint('That QR has no Solana token in it. Try another.')
            return
          }
          handled.current = true
          router.back()
          openTarget(target)
        }}
        style={{ flex: 1 }}
      />
      <View className="absolute inset-x-0 bottom-0 items-center gap-3 bg-black/60 px-6 pb-10 pt-4">
        <View className="h-1 w-12 rounded-full bg-white/40" />
        <Text className="text-center text-base text-white">{hint}</Text>
      </View>
      <View className="absolute left-0 right-0 top-1/4 items-center" pointerEvents="none">
        <View className="h-64 w-64 rounded-3xl border-4 border-white/80" />
      </View>
    </View>
  )
}
