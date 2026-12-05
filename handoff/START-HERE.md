# Session handoff

**Checkpoint, Saturday 5 December 2026 (Sydney).** Written by Claude Code (Opus 5.5). The repository holds the untouched `expo-kit-wallet` scaffold plus the delivery contract and 12 planned outcomes. No product code yet.

## Begin from a new checkout

Read [AGENTS.md](../AGENTS.md), run `python3 -B scripts/check.py`, then open [tracker #1](https://github.com/nissan/reddi-afterhours/issues/1), the live issue and open pull requests. Check base and head SHA before claiming. The [issue mirrors](../docs/issues/) allow an offline spec review, but a stale snapshot cannot establish ownership.

## Next work, in order

| # | Work packet | Next action and proof |
|---|---|---|
| 1 | [#2](https://github.com/nissan/reddi-afterhours/issues/2) CI and dev build | Owner confirms scenarios; add the APK workflow; run `npx solana-mobile@latest doctor` on the Mac. |
| 2 | [#3](https://github.com/nissan/reddi-afterhours/issues/3) gap engine | Design the inputs and session calendar, then build with recorded fixtures. |
| 3 | [#6](https://github.com/nissan/reddi-afterhours/issues/6) + [#10](https://github.com/nissan/reddi-afterhours/issues/10) sign-in and signed APK | Execution first: wallet sign-in on the device and a signed release APK by 9 Dec, before polish. Owner creates the keystore. |
| 4 | [#4](https://github.com/nissan/reddi-afterhours/issues/4) backend | Choose hosting in Design (candidate: free Supabase project); owner creates the project and secret. |

## Deadlines (Sydney time)

- CoinGecko Analyst access form: 13 Dec 10:59 am (12 Dec 23:59 UTC).
- Feature freeze 12 Dec.
- Superteam Earn submission planned for 16 Dec 10:59 am (15 Dec 23:59 UTC); the Seeker listing does not state its own deadline, so confirm it.

## Rules every model keeps

- No CoinGecko key in the APK, the repository, logs or fixtures.
- Merging, signing keys, store submission, hosting projects and anything sent outside the repo need Nissan.
- One branch per outcome; claim the issue first; rerun `scripts/check.py` before asking for review.
