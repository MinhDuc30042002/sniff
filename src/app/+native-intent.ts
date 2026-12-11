import { getShareExtensionKey } from 'expo-share-intent'

/** Text shared from Telegram / X arrives as a deep link: send it to the share landing screen. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    return path.includes(`dataUrl=${getShareExtensionKey()}`) ? '/shared' : path
  } catch {
    return '/'
  }
}
