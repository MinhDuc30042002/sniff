# Sniff: smell a Solana token before you buy it

**Scan a QR, paste a link, or share a token from Telegram or X. In five seconds Sniff tells you, in plain words, what could go wrong, with the number that proves it. Then it lets you buy (or dump) from your own wallet.**

Native Android app for Seeker, built for the CoinGecko × Superteam _Long Tail_ hackathon (Seeker Mobile Apps track).

> ⬇️ **APK:** [sniff-v1.0.0.apk](https://github.com/MinhDuc30042002/sniff/releases/latest/download/sniff-v1.0.0.apk) (arm64-v8a + x86_64, [all releases](https://github.com/MinhDuc30042002/sniff/releases)) · 🎬 **Demo (2½ min):** [youtu.be/_meZi_MuXKI](https://youtu.be/_meZi_MuXKI)

<!-- screenshots: docs/shots/*.png -->

| Sniff                        | Report                           | Bag check                  | Signed verdict                   |
| ---------------------------- | -------------------------------- | -------------------------- | -------------------------------- |
| ![home](docs/shots/home.png) | ![report](docs/shots/report.png) | ![bag](docs/shots/bag.png) | ![signed](docs/shots/signed.png) |

## Why

On Solana, most money is lost in the first minutes after a launch: mint authority left on, freeze authority left on, $1k of liquidity, ten wallets holding half the supply, a dev selling into every buy. All of that is public data, but it lives across five websites, and nobody checks five websites while a Telegram call is pumping.

Sniff turns that into one screen you read in five seconds, on the device you trade from.

## What it does

- **Sniff anything.** Paste an address or any link from pump.fun, Dexscreener, Birdeye, Solscan, Jupiter or GeckoTerminal. Scan a token QR with the camera. Or share a message from Telegram or X straight into Sniff.
- **A verdict, not a dashboard.** `DANGER`, `CAREFUL` or `LOOKS OK`, a 0–100 score, and every finding spelled out with its number, for example:
  - "Only $1.4k in the main pool: selling $1,000 would drop the price ~83%."
  - "Top 10 wallets hold 62% of supply. The biggest wallet holds 31%."
  - "Down 39% in the last hour, 10 sells vs 6 buys."
- **Exit math.** What a $100 or $1,000 sell does to the price, from the main pool's reserves.
- **Buy from the report.** A Jupiter quote shows what you get and the price impact, and Mobile Wallet Adapter signs the swap. On a `DANGER` token you must confirm twice.
- **Bag check.** Connect your wallet, and Sniff scores every token you already hold, shows the dollars at risk, and offers a one-tap sell to SOL for the red ones.
- **Sign your sniff.** Your wallet signs the verdict (Mobile Wallet Adapter `sign_messages`: free, no SOL needed), Sniff verifies the ed25519 signature on the phone, and you can share it or also write it on-chain as a memo.
- **Just launched / Trending.** A live feed of new and hot Solana pools, one tap from a verdict.
- **Seeker aware.** Shows your `.skr` domain and Seeker Genesis Token status.

## How Coingecko API is used

Coingecko onchain data is the whole product. Every verdict comes from these endpoints (network `solana`), fanned out in parallel by the proxy into one call per report:

| What Sniff shows                                                                                 | Coingecko endpoint                                             |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Mint and freeze authority, honeypot flag, holder count, top-10 distribution, GeckoTerminal score | `GET /onchain/networks/solana/tokens/{address}/info`           |
| Liquidity, pool age, buys and sells per hour, price change, exit math                            | `GET /onchain/networks/solana/tokens/{address}/pools`          |
| Biggest wallets and their share of supply                                                        | `GET /onchain/networks/solana/tokens/{address}/top_holders`    |
| Big sells in the latest trades                                                                   | `GET /onchain/networks/solana/tokens/{address}/trades`         |
| 48-hour price line                                                                               | `GET /onchain/networks/solana/tokens/{address}/ohlcv/hour`     |
| Pool links (Dexscreener, GeckoTerminal) resolved to their token                                  | `GET /onchain/networks/solana/pools/{address}`                 |
| Dollar value of each holding in Bag check                                                        | `GET /onchain/simple/networks/solana/token_price/{addresses}`  |
| Just launched / Trending feed                                                                    | `GET /onchain/networks/solana/new_pools`, `.../trending_pools` |

The rules that turn this data into a verdict live in one pure, readable file: [`src/features/sniff/util/sniff-risk.ts`](src/features/sniff/util/sniff-risk.ts).

Every screen that shows Coingecko data carries the "Data provided by CoinGecko" attribution, linking to coingecko.com.

**No API key ships in the APK.** The app only talks to a small Cloudflare Worker ([`proxy/`](proxy/)) that holds the key as a secret, allow-lists the endpoints above, and caches answers at the edge.

## How Solana Mobile is used

- Built from the official `expo-kit-wallet` template (`npx solana-mobile@latest create`).
- **Mobile Wallet Adapter** (`@wallet-ui/react-native-kit`):
  - connects the wallet;
  - signs and sends Jupiter swap transactions (buy from a report, sell from Bag check);
  - signs the verdict message (`sign_messages`), verified on-device;
  - signs and sends an optional memo transaction that records the verdict on-chain.
- **On-chain data:** reads the wallet's SPL and Token-2022 balances for Bag check.
- **Seeker:** `@solana-mobile/skr-domain` for the `.skr` name, and `@solana-mobile/skr-genesis-token` for Seeker Genesis Token status.
- **Phone-only:** camera QR scanning, the Android share sheet (share a message from Telegram or X into Sniff), and deep links (`sniff://token/<mint>`).

### Try the wallet flow as a judge
1. Install the APK and the [Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases) (or Phantom or Solflare).
2. Sniff any token, scroll to **Sign your sniff**, tap **Connect wallet** (authorize), then **Sign with wallet** and see "✓ Signed and verified". No SOL needed.
3. Optional: **Put on Devnet** sends the same verdict as a memo transaction (needs a little devnet SOL from faucet.solana.com).
4. Switch the network to **mainnet** in the header to get live Jupiter quotes and buy or sell with a funded wallet.

## Build it yourself

Requirements: Node 22, JDK 17, Android SDK 35.

```bash
npm install
cp .env.example .env                       # set EXPO_PUBLIC_SNIFF_PROXY
npx expo prebuild -p android
cd android && ./gradlew assembleRelease     # APK in app/build/outputs/apk/release/
```

Proxy:

```bash
cd proxy
cp .dev.vars.example .dev.vars              # COINGECKO_API_KEY=... (never committed)
npx wrangler dev                            # local
npx wrangler secret put COINGECKO_API_KEY   # once
npx wrangler deploy                         # https://sniff-proxy.<you>.workers.dev
```

Without a key, the proxy falls back to the public GeckoTerminal API: everything but top holders, trades and the price line.

## Project layout

```
src/features/sniff/
  util/sniff-risk.ts            the rules: report -> checks -> score -> verdict
  util/sniff-parse-address.ts   finds the token in a pasted link, QR or shared message
  data-access/                  proxy client, Jupiter quotes and swaps, wallet holdings
  sniff-feature-home.tsx        paste / scan / recent / feed
  sniff-feature-report.tsx      the report, buy, sign-your-sniff, share
  sniff-feature-wallet-check.tsx  Bag check
proxy/src/index.ts              Cloudflare Worker that keeps the Coingecko key
```

Built from scratch during the hackathon, starting 11 December 2026.

## License

MIT
