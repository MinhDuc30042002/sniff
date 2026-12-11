import { address } from '@solana/kit'
import { useLocalSearchParams } from 'expo-router'

import { SniffFeatureWalletCheck } from '@/features/sniff/sniff-feature-wallet-check'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'

/** Bag check for any wallet someone pastes: a dev's wallet, a caller's wallet, your other wallet. */
export default function Bag() {
  const { owner } = useLocalSearchParams<{ owner: string }>()
  return (
    <ShellUiPage>
      <SniffFeatureWalletCheck owner={address(owner)} />
    </ShellUiPage>
  )
}
