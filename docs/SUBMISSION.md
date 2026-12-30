# What was submitted

GapWatch (this repository, `reddi-afterhours`) was entered in the **Seeker Mobile** track of the
CoinGecko Long Tail hackathon on Superteam Earn. The form was submitted on 13 December 2026 at
7:29 pm Sydney (08:29 UTC). The deadline was 15 December 2026 23:59 UTC. This page records the entry
as submitted. The result of the judging is not recorded here.

| Field | Value |
|---|---|
| Link to the submission (pitch video, about one minute) | https://youtu.be/xGnA_x44Oss |
| Public repository | https://github.com/nissan/reddi-afterhours |
| Installable APK | https://github.com/nissan/reddi-afterhours/releases/tag/v0.1.9 |
| Demo video (2:57) | https://youtu.be/gql7tPbwVKQ |
| Post on X | https://x.com/redditech/status/2132007922326806791 |
| Team X handle | @redditech |
| Revision judged | `main` at `4557fbb`; release `v0.1.9` (digests in the README) |

**One-line pitch.** GapWatch: an Android app that tells you when a tokenized stock on Solana drifts
from its real share price while the exchange is closed.

## Answers as submitted

### What role does the CoinGecko API play?

On 6 December, with Wall Street shut for the weekend, a tokenized NVIDIA share on Solana traded 7.4%
above Friday's close. Tokenized stocks trade around the clock and the real shares do not, so that gap
opens when nobody is looking. GapWatch watches it from the phone. Everything on the board comes from
CoinGecko.

Choosing what to watch (once a day):

- `/rwas/markets` (asset_type=stock, by market cap): the 60 largest tokenized stocks are the candidates. The board keeps up to 24 that have a Solana wrapper with at least $10k in its pool and a share price to compare against.
- `/rwas/{id}?tokens=true`: each stock's Solana mints and their issuer (xStocks, Backpack, Ondo, Securitize), plus the stock's logo.
- `/rwas/issuers/{id}` and `/onchain/networks/solana/tokens/multi/{mints}`: issuer and token images.

Measuring the gap (every scan, two calls):

- `/derivatives/underlyings` (underlying_type=rwa): the reference share price for every stock on the board in one call.
- `/onchain/simple/networks/solana/token_price/{mints}` with total reserve: every wrapper's on-chain price and pool size in one batched call. No alert for a pool under $10k.

Saying what a gap has meant before (backfill):

- `/onchain/networks/solana/tokens/{mint}/ohlcv/hour`: twelve weeks of hourly token history, so the app can say how similar closed-market gaps ended. The counts describe the recorded sample, not a forecast.

The app also refuses bad data. One night the Backpack SK Hynix token was priced at $110,112.68 with
no other wrapper near it; GapWatch set the price aside and logged it rather than headline an 82,474%
gap. All CoinGecko calls run on the backend (a Supabase Edge Function). The key is not in the APK or
the repository. A scan is two calls every five minutes, about 17,500 a month.

### How does the project use Solana?

GapWatch is a native Expo / React Native app started from the official `expo-kit-wallet` template;
the first commit is the untouched scaffold. Saving alert settings is Sign In With Solana through
Mobile Wallet Adapter: a message signature, no transaction and no fee. The backend verifies the
Ed25519 signature, domain, address and a five-minute issued-at window before storing anything.

Also on Solana: the app reads the connected wallet's tokenized-stock holdings from mainnet
(read-only); from an alert, Act asks Jupiter for a live quote and checks it against the user's band
again, and if the discount is no longer there the wallet never opens; the scan reads each Token-2022
mint's multiplier and pause setting over RPC so a rebase or pause is not mistaken for a gap. For
Seeker: the wallet tab shows the Seeker Genesis Token badge and `.skr` name, and Genesis holders get
a one-minute board.

Tested on the exact release: on 13 December the v0.1.9 APK from the GitHub release (digest checked)
was installed fresh on an Android 15 emulator and the flow was run with Solflare 2.33.3. Approve,
decline and an unanswered wallet each showed the expected message, and the test alert arrived with
its actions. Phantom was last run end to end on v0.1.5. v0.1.9 also runs on a Seeker (arm64),
checked 11 December.

### Feedback on building with the CoinGecko API

`/rwas` with tokens plus `/derivatives/underlyings` gave us issuer, mints and a reference share price
without a second vendor, and the batched on-chain token price call keeps a 24-stock board to two
calls per scan. Two things to know: some Ondo and Securitize wrappers have no on-chain price, and we
saw one implausible wrapper price that we now guard against. A timestamp and session flag on the
underlying share price would make closed-market comparisons easier.

### Limits stated in the entry

A gap is not a forecast and the app never says a token "will rise". Android decides background-check
timing (at least 15 minutes). The optional due-diligence card calls our separate AI Agents entry,
Reddi-REDD; the board, alerts, widget and wallet actions work without it.

## Related writing

A build write-up covering both Long Tail entries, "Right number, wrong pool", was published on
23 December 2026 at https://reddi.tech/blog/right-number-wrong-pool-coingecko-long-tail.
