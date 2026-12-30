# Long Tail hackathon close-out · GapWatch

Written 31 December 2026 (Sydney) by Claude Code (Claude Fable 5.2, cloud session, reasoning tier
unknown) at the owner's request to park the project. It covers 5 to 13 December 2026. The entry as
submitted is in [SUBMISSION.md](../SUBMISSION.md). Measured time, token cost and the judging result
were not recorded and are unknown here.

## Outcome

One entry was submitted to the Seeker Mobile track on 13 December from `main` at `4557fbb` with the
signed release `v0.1.9`. The repository went from an untouched Solana Mobile template on 5 December
to a native app with a live gap board, a scanning backend that keeps the CoinGecko key off the phone,
wallet sign-in, background alerts, a home-screen widget, closed-market gap history, a Jupiter quote
check and nine releases. The owner confirmed v0.1.7 on his Seeker on 9 December. Submission to the
Solana dApp Store was deferred by the owner until after the hackathon and has not been done.

## What held up

| Practice | Evidence | Decision |
|---|---|---|
| The gap engine is one dependency-free file shared by the app and the backend, with a test that fails if the copies drift. | `npm run sync:shared`, `npm test`. | **KEEP.** |
| Two CoinGecko calls per scan for the whole board, with discovery once a day. | About 17,500 calls a month at five-minute scans. | **KEEP.** |
| The key never reaches the phone: all CoinGecko calls run in the backend. | Track rule; README. | **KEEP.** |
| Refuse to show an impossible number. A price more than 25% from the reference with no liquid sibling near it is set aside and logged. | The Backpack SK Hynix reading of 10 December (below). No false flags in the first day. | **KEEP.** |
| Check the fill, not the last price, before opening a wallet. | Three board discounts on 9 December all quoted above the share price on Jupiter: the discount was not fillable. | **KEEP.** It is also the honest story. |
| Sign In With Solana for saving settings: a message signature, no transaction, works with no funds. | Backend verifies signature, domain, address and a five-minute window. | **KEEP.** |
| Build the APK in GitHub Actions or on the owner's Mac, never in a cloud sandbox. | The sandbox has no JDK 17 or Android SDK. | **KEEP.** |

## What went wrong

| Observation | What we changed | Still open |
|---|---|---|
| On 10 December the board's hero showed SK Hynix at +82,474%. CoinGecko's aggregate on-chain price for one wrapper read $110,112 while every pool traded between $118 and $188. CoinGecko corrected itself within the hour. | The suspect-price guard and an anomaly log, deployed the same day. | The guard was deployed after the reading, so it did not stop an alert that day. |
| The wallet flow was first proven only on a test wallet that showed "Verification failed" for the app identity. | An app-identity site, real-wallet runs with Solflare and Phantom, and a v0.1.9 fresh-install run. | Phantom was last run end to end on v0.1.5. |
| Solflare dropped the connection after its backup reminder; Phantom stalled on the sign-in message on the emulator. | Warm the wallet first. | None. |
| A funded-wallet rejection shot was never recorded because no fillable discount appeared. | Deferred by the owner to [#75](https://github.com/nissan/reddi-afterhours/issues/75). | Open. |
| The backend bundle with the Solana SDK measured 25 MB and the function host timed out bundling it. | The Genesis Token check ships as plain JSON-RPC. | None. |
| Token history exists hourly per token but there is no share-price history, so "similar gaps" uses the token's own regular-hours price as the reference. | Labelled as such in the app. | [#76](https://github.com/nissan/reddi-afterhours/issues/76). |
| The RPC's `uiAmount` for xStocks is already scaled by the Token-2022 multiplier. | Holdings use raw amount and decimals. | None. |
| The video showed behaviour that the linked APK did not yet have. | The README was moved to the release that matched before submission. | Record against the release you will link. |
| Several threads shared one checkout on the owner's Mac and one of them switched its branch under another's dev server. | One git worktree per thread. | None. |

## Decisions the owner made that a later session should not reopen without him

- GapWatch is a separate product from Reddi-REDD and must not import its code. One exception (9 December): the optional due-diligence card may be fetched from Reddi-REDD's agent and validated on the phone.
- No real-funds swap is ever run without his explicit approval.
- The test wallet stays out of submission videos.
- dApp Store submission happens after the hackathon; he approves the publisher wallet prompts.
- A "bring your own CoinGecko key" setting is the first change after the hackathon ([#50](https://github.com/nissan/reddi-afterhours/issues/50)).

The full list is in [DECISIONS.md](../DECISIONS.md).

## Open issues when parked

These stay open. Each line is the builder's reading on 31 December, not a per-scenario verification.

| Issues | Reading |
|---|---|
| [#1](https://github.com/nissan/reddi-afterhours/issues/1), [#11](https://github.com/nissan/reddi-afterhours/issues/11) | Entry delivered and submitted. Close when the owner accepts this record. |
| #2 to #6, #8, #10 | Built and shipped in v0.1.9. Not closed because no one confirmed each scenario. |
| #7 | Local background alerts shipped. Push through a messaging service needs the owner's project. |
| #9 | Genesis tier and store assets shipped. The dApp Store submission itself is not done. |
| #17 | SKR-paid watch slots. Not built; needs the owner. |
| #50 | Bring your own CoinGecko key. Not built. This decides whether the app outlives the hackathon's API access. |
| #75, #76 | Fillable-discount check with a funded rejection, and share-price change time. Not built. |

## Where things are

- Code: `main`. There were no open pull requests and no uncommitted work on 31 December. Old `claude/*` and `codex/*` branches are merged history and were left in place.
- Backend: a `gapwatch` schema and one Edge Function in the Supabase project `reddi-redd`, scanning every five minutes on a schedule. It keeps running and keeps calling CoinGecko with the key issued for the hackathon. If that access ends, the board falls back to its labelled sample.
- Releases: `v0.1.1` to `v0.1.9` on GitHub; `v0.1.9` is the submitted one.
- App-identity site: https://gapwatch-mu.vercel.app.
- Demo source, captures, deploy scripts and booth projects are on the owner's MacBook, not in git: `~/code/reddi-afterhours-captures/` and `~/rap-marketing/`.
- The signing keystore and all keys are with the owner. None are in this repository.

## Questions for the next session

- Does the backend keep scanning once the hackathon API access ends, and on whose key?
- Is the dApp Store submission still wanted, and with which release?
- Should the gap scan become a paid service other agents can call, rather than only an app backend?
