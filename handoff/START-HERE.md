# Session handoff

**Parked, Thursday 31 December 2026 (Sydney).** The CoinGecko Long Tail hackathon has ended. GapWatch was submitted to the Seeker Mobile track on 13 December from `main` at `4557fbb` with release `v0.1.9`. There is no work in progress, no open pull request and nothing uncommitted. Written by Claude Code (Claude Fable 5.2). The earlier handoff of 5 December is in this file's Git history.

Read these first:

- [What was submitted](../docs/SUBMISSION.md): links, the release and the form answers.
- [Close-out retrospective](../docs/retrospectives/2026-12-long-tail-closeout.md): what held up, what went wrong, owner decisions to preserve, open issues.
- [Decisions](../docs/DECISIONS.md), [journal](../docs/JOURNAL.md) and [the pitch and its sources](../docs/PITCH.md).

## Begin from a new checkout

Read [AGENTS.md](../AGENTS.md), run `python3 -B scripts/check.py`, then open [tracker #1](https://github.com/nissan/reddi-afterhours/issues/1), the live issue and open pull requests. Check base and head SHA before claiming. The [issue mirrors](../docs/issues/) allow an offline spec review, but a stale snapshot cannot establish ownership.

`npm install` and `npm test` run without a device. APK builds need JDK 17 and the Android SDK: use GitHub Actions or the owner's Mac, not a cloud sandbox.

## What is running

| Thing | State on 31 Dec | Owner action if it should stop |
|---|---|---|
| Backend | One Edge Function and a `gapwatch` schema in the Supabase project `reddi-redd`, scanning every five minutes on a schedule with the CoinGecko key issued for the hackathon. | Unschedule the scan jobs. If the key stops working the app shows its labelled sample board. |
| Releases | `v0.1.1` to `v0.1.9` on GitHub. `v0.1.9` is the submitted one; its digests are in the README. | None. |
| App-identity site | https://gapwatch-mu.vercel.app, which wallets read for the app name and icon. | Keep while any release is in use. |
| dApp Store | Not submitted. Store assets are in `docs/dapp-store/`. | The owner approves the publisher wallet prompts. |

Nothing here spends real money. The signing keystore, the CoinGecko key and all wallets are with the owner and are never printed, logged or committed.

## If work resumes

| Candidate | Where it is recorded | Needs |
|---|---|---|
| Bring your own CoinGecko key, so the app outlives our access | [#50](https://github.com/nissan/reddi-afterhours/issues/50) | Builder |
| Submit to the Solana dApp Store | [#9](https://github.com/nissan/reddi-afterhours/issues/9) | Owner at the publisher portal |
| Act only on discounts that fill; record a funded wallet rejecting | [#75](https://github.com/nissan/reddi-afterhours/issues/75) | A funded demo wallet and owner approval |
| Show when the share price behind a gap last changed | [#76](https://github.com/nissan/reddi-afterhours/issues/76) | Builder |
| Push alerts through a messaging service | [#7](https://github.com/nissan/reddi-afterhours/issues/7) | Owner's project |
| Offer the gap scan as a paid service to other agents | [reddi-agent-protocol #1538](https://github.com/nissan/reddi-agent-protocol/issues/1538) | Owner decision |

## Rules that still apply

- GapWatch must not depend on Reddi-REDD's code at runtime. The optional due-diligence card is the one agreed exception.
- The CoinGecko key stays out of the APK and the repository.
- The wallet flow stays on devnet or read-only on mainnet. No real-funds swap without the owner's explicit approval.
- Merging, releasing, signing, store submission and backend deploys need the owner.
- On a shared machine, build in your own git worktree; never switch the branch of a checkout another session is serving from.
