# GapWatch (reddi-afterhours)

**After-hours drift alerts for tokenized stocks on Solana, built for Solana Mobile.**

**[Watch the GapWatch demo (2:57)](https://youtu.be/gql7tPbwVKQ)** with English captions. It shows the Solflare sign-in, a test alert, similar-gap history and a Jupiter quote check.

Tokenized stocks (xStocks, Ondo, Backpack, Securitize) trade on Solana around the clock. The real shares
don't. When the issuer's mint and redeem machinery is idle (nights, weekends, holidays), the on-chain price
can drift from the share. GapWatch shows that gap per issuer, says whether it means anything (thin pool,
market closed, redemption open or closed), and alerts you on the lock screen when it crosses your line.
Why this matters, and what backs each token: [docs/PITCH.md](docs/PITCH.md).

Seeker Mobile track entry for the CoinGecko Long Tail hackathon, submitted 13 December 2026 ([what was submitted](docs/SUBMISSION.md), [why it exists in one minute](https://youtu.be/xGnA_x44Oss)). The hackathon has ended and the project is parked; [the handoff](handoff/START-HERE.md) says how to pick it up. Built from the official Solana Mobile
`expo-kit-wallet` template (`npx solana-mobile@latest create`); the first commit is the untouched scaffold.

| Gap board | Alerts, saved with a wallet signature | Home-screen widget |
| --- | --- | --- |
| ![Gap board](docs/dapp-store/screenshots/01-board.png) | ![Alerts](docs/dapp-store/screenshots/05-saved.png) | ![Widget](docs/dapp-store/screenshots/06-widget.png) |

## Judge path: four steps

1. **Download.** On a phone or Seeker, get
   [gapwatch-v0.1.9-arm64-v8a.apk](https://github.com/nissan/reddi-afterhours/releases/download/v0.1.9/gapwatch-v0.1.9-arm64-v8a.apk)
   (48 MB). On an x86_64 emulator, get the universal
   [gapwatch-v0.1.9.apk](https://github.com/nissan/reddi-afterhours/releases/download/v0.1.9/gapwatch-v0.1.9.apk)
   (145 MB) instead. Both are on the [v0.1.9 release](https://github.com/nissan/reddi-afterhours/releases/tag/v0.1.9).
   v0.1.9 was checked on a Seeker (arm64) and an x86_64 emulator on 11 Dec: install over USB, cold start, live board,
   similar-gap history.
2. **Install.** Allow installs from your browser or file manager, then open the APK.
3. **Open.** GapWatch shows the live gap board straight away, with no sign-in needed to look.
4. **Sign in and save.** On **Gaps**, tap the **sliders** at the top right (labelled **Alert settings**).
   Set your two lines, scroll down and tap **Sign in with your wallet and
   save**, then approve in your wallet. Look for **Saved** back in GapWatch. Signing in signs a message only: no transaction and no fee.
   Tip: if your wallet opens but shows no sign-in request, it may have been asleep; leave it open and tap the
   button again.

**See an alert now.** Real alerts wait for a gap to cross your line. To see one at once, scroll back up on **Alerts** and tap **Send me a test
alert**. Allow notifications if asked. GapWatch posts a notification labelled "Test alert" with today's widest gap, its session
and the CoinGecko attribution, and changes none of your settings.

![A GapWatch test alert landing on the phone](docs/screenshots/alert.gif)

| Wallet tested (9 Dec, v0.1.5, Android 15 emulator) | Version | Approve | Reject |
| --- | --- | --- | --- |
| Solflare | 2.33.3 | Signs in and saves | "Sign-in cancelled in your wallet. Nothing was saved." |
| Phantom | 26.44.0 | Signs in and saves (Connect, then Sign message) | "Sign-in cancelled in your wallet. Nothing was saved." |

We also check builds with Solana Mobile's developer test wallet (`fakewallet`, debugging only): it signs in
and saves on v0.1.5. All three show the GapWatch name and icon from [gapwatch-mu.vercel.app](https://gapwatch-mu.vercel.app),
which publishes the app's [Digital Asset Links](https://gapwatch-mu.vercel.app/.well-known/assetlinks.json)
for package `tech.reddi.afterhours` and the signing certificate below. Wallets verify the app against it:
the test wallet reports "Verification successful" and Phantom shows no identity warning (checked 9 Dec,
[#45](https://github.com/nissan/reddi-afterhours/issues/45)).

| APK | SHA-256 |
| --- | --- |
| `gapwatch-v0.1.9-arm64-v8a.apk` | `3c4201c2a62f5246f0454e268d6949ebf638c43c8552955b2619a77be51e542f` |
| `gapwatch-v0.1.9.apk` (universal) | `fbe70a666bf34309525c1b647be549afb369eea1bd3abb01418260c33cc3cab5` |

Both are signed with certificate SHA-256
`BF:AA:30:9F:C4:6D:44:9F:0C:84:C2:F2:2D:23:79:BD:07:D8:AE:B8:CE:1B:E7:43:8D:59:05:0E:D5:67:D4:5B`.

**Wallet verification on v0.1.9 (13 Dec).** The release APK (digest above) was installed fresh on an Android 15
emulator and run with Solflare 2.33.3. Approve: "✓ Saved" and "Saved for 8YMg…cLNi." Decline in the wallet:
"Sign-in cancelled in your wallet. Nothing was saved." Wallet left unanswered: "Couldn't reach your wallet. Open
and unlock it, then try again." The test alert arrived with its Open, Snooze 1h and Adjust band actions. The table
above records the v0.1.5 runs, which are the latest for Phantom.

Two things to know. GapWatch waits about 30 seconds for the wallet after you tap the button, so approve promptly;
with two wallets installed, Android first asks which one to open and that uses part of the wait. Your two lines
are kept on the phone for local alerts as soon as you change them. The signature is what saves them to the
backend for your wallet, and "Nothing was saved" refers to that signed save.

## What it does

- **Gap board.** Every stock CoinGecko lists with a liquid Solana wrapper (24 on 9 Dec), each wrapper's
  price against the real share price, scaled by the token's on-chain multiplier. Each row shows the session
  (pre-market, after hours, overnight, weekend, holiday), pool size, and whether that issuer's redemption
  is open now.
- **How similar gaps closed.** The board and alerts show how past gaps of the same kind closed at the next
  open, from CoinGecko's hourly token history for weekend and overnight gaps (labelled as backfilled)
  and from our own scans.
- **Holdings and one-tap swaps.** The app shows the connected wallet's tokenized-stock holdings in dollars.
  From an alert, Act or Reduce builds a Jupiter swap that you review and sign in your wallet through
  Mobile Wallet Adapter.
- **Two lines you set.** A risk threshold (drift either way) and a fair-value band (how far below the
  share a token must trade before it's worth a look). A rise of 10% or more with a flat share price is
  flagged as a spike likely to revert, never as a buy-in.
- **Stays quiet on noise.** No alert for a pool under $10k, a wrapper with no price, or a Securitize token
  outside its quoted hours. Alerts latch, re-arm only 0.5 points back inside the line, and cool down for
  an hour.
- **Phone-native.** Lock-screen notifications with Open, Snooze 1h and Adjust band actions; a background
  check about every 15 minutes; a home-screen widget with the 3 widest gaps; long-press shortcuts
  (Widest gap now, Pause alerts 1h); haptics on every control; an optional fingerprint or face lock on
  alert changes.

## How the CoinGecko API is used

All CoinGecko calls run on the backend (a Supabase Edge Function). The API key never ships in the APK or
this repository.

| Endpoint | What for | How often |
| --- | --- | --- |
| `/rwas/{id}?tokens=true` | The Solana mints for each stock and their issuer (`platforms.solana`, `issuer_details`) | Once a day |
| `/derivatives/underlyings?rwa_ids=…&underlying_type=rwa` | The reference share price (`current_price`) | Every scan |
| `/onchain/simple/networks/solana/token_price/{mints}?include_total_reserve_in_usd=true` | Each wrapper's on-chain price and pool reserve | Every scan, one batched call |
| `/onchain/networks/solana/tokens/{mint}/ohlcv/hour` | Hourly token history that fills the similar-gap record for weekend and overnight gaps | Backfill, on demand |

A scan is 2 calls every 5 minutes (about 17.5k a month). Seeker Genesis Token holders get a 1-minute
board, scanned only while one is watching. Every price in the app shows "Data provided by CoinGecko" with a
link.

## How Solana Mobile is used

- **Template:** `expo-kit-wallet` (Expo SDK 58, React Native 0.88, `@solana/kit`, `@wallet-ui/react-native-kit`).
- **Mobile Wallet Adapter:** saving alert settings signs in with Sign In With Solana through MWA. It's a
  message signature (no transaction, no fee). The backend verifies the Ed25519 signature, the domain,
  the address and a 5-minute Issued At window before storing anything. Sign-in asks the wallet for
  mainnet (from v0.1.5), so Phantom works in its default mode; it still moves no funds.
- **Seeker:** the wallet tab shows the Seeker Genesis Token badge and `.skr` name (template hooks). The
  backend checks Genesis Token ownership on mainnet (read-only) and gives holders the 1-minute tier.
- **Token-2022 on-chain reads:** the scan reads each mint's `scaledUiAmountConfig` multiplier and
  `pausableConfig` through Solana RPC, so a dividend rebase or a pause is not mistaken for a gap.
- **Android features:** notification channels and actions (`expo-notifications`), background task
  (`expo-background-task`), home-screen widget (`react-native-android-widget`), app shortcuts
  (`expo-quick-actions`), biometrics (`expo-local-authentication`), haptics (`expo-haptics`).

## Run it

Needs Node 22+, JDK 17 and the Android SDK (a development build, not Expo Go).

```bash
cp .env.example .env.local   # set EXPO_PUBLIC_GAPWATCH_API_URL, or leave it empty for the labelled sample board
npm ci
npm run android              # builds and installs the dev client on a device or emulator
npm test                     # gap engine, alerts, widget rows, tiers, sign-in verification
```

Without a backend URL the app shows a real CoinGecko capture from 5 Dec 2026, labelled "Sample", and never
sends alerts from it. For the wallet flow on an emulator, install a test wallet such as the Mobile Wallet
Adapter `fakewallet`.

### Backend (Supabase)

Code in `supabase/` (schema `gapwatch`, function `gapwatch`). Shared logic is copied from
`src/features/gap/` by `npm run sync:shared`.

1. Apply `supabase/migrations/*.sql`.
2. Set function secrets: `COINGECKO_API_KEY`, `COINGECKO_PLAN` (`pro` or `demo`), `CRON_SECRET`, and
   optionally `SOLANA_RPC_URL` and `SOLANA_MAINNET_RPC_URL`. For the due-diligence card (#65), set
   `REDD_ORIGIN` (the Reddi-REDD web origin); paid briefs stay off unless `DD_PAID_RUNS=on`, capped by
   `DD_MAX_USDC` (default 0.01, devnet).
3. `supabase functions deploy gapwatch --no-verify-jwt`.
4. Schedule the scans with `supabase/cron.sql.example`.

Endpoints: `GET /quotes` (cached board), `POST /scan` (cron only), `POST /watchlist` (signed in),
`GET /dd-card` and `GET /dd-quote` (`?mint=` of a wrapper on the board) and `POST /dd-run` (paid, off by default).

## Limits

- The test button posts a local example immediately. A real alert requires a qualifying scan. The
  Genesis tier changes backend scan frequency, while Android schedules checks on the phone.
- The optional due-diligence card asks the GapWatch backend for a [Reddi-REDD](https://github.com/nissan/reddi-redd)
  brief. The board, wallet save and local alerts work independently of that service.

- A gap is not a forecast. Weekend token moves point the right way about as often as guessing "up"
  (see [docs/PITCH.md](docs/PITCH.md)). Alerts say "cheaper than your band", never "will rise".
- Ondo and Securitize wrappers often have no CoinGecko price; they show as such, not as zero.
- Android decides the background-check timing (at least 15 minutes). Push through FCM is planned.

## After the hackathon

We found GapWatch useful enough in daily use that we plan to keep it running and are submitting it to the
Solana dApp Store. The first planned change after the hackathon is a "bring your own CoinGecko key" setting
([#50](https://github.com/nissan/reddi-afterhours/issues/50)): the key stays in the phone's secure storage
and still goes through the backend, so no key ever ships in the APK, and the board shows which plan the key
is on. That keeps the app working for its users after the hackathon's complimentary API access ends.

## Built during the hackathon

Everything here is new. The repository was created on 5 December 2026; its first commit is the untouched
`expo-kit-wallet` scaffold, and every later commit (gap engine, board, backend scan, Sign In With Solana,
alerts, widget and shortcuts, Genesis Token tier, signed release) was built for this hackathon.

## Delivery

Work is planned and tracked as GitHub issues ([tracker #1](https://github.com/nissan/reddi-afterhours/issues/1)),
with decisions in [docs/DECISIONS.md](docs/DECISIONS.md) and the contract in [AGENTS.md](AGENTS.md).

Data provided by [CoinGecko](https://www.coingecko.com/).
