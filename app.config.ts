import type { ConfigContext, ExpoConfig } from 'expo/config'

/**
 * app.json holds the app; this only adds what depends on the build:
 * a local test build (EXPO_PUBLIC_SNIFF_PROXY=http://localhost:8787 + `adb reverse`)
 * may talk plain HTTP to the proxy on the dev machine. Release builds point at
 * the deployed https worker and keep cleartext off.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const proxy = process.env.EXPO_PUBLIC_SNIFF_PROXY ?? ''
  const localTest = proxy.startsWith('http://')
  return {
    ...(config as ExpoConfig),
    plugins: [...(config.plugins ?? []), ['expo-build-properties', { android: { usesCleartextTraffic: localTest } }]],
  }
}
