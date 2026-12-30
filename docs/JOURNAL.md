# Activity, decisions and blog evidence

One entry per material event. Link the issue, PR/commit, check, source or transaction that supports it. Separate the event date from the date an entry was reconstructed. Write “unknown” for missing timings, cost or model identity.

## 5 December 2026 · scope and plan (Sydney)

| Event or decision | Why it mattered | Evidence and permissible claim |
|---|---|---|
| Nissan chose a separate Seeker Mobile entry: an after-hours gap alert app for tokenized stocks on Solana. | One project per track; reddi-redd stays in AI Agents. | [Tracker](https://github.com/nissan/reddi-afterhours/issues/1). Planning evidence. |
| Template `expo-kit-wallet` chosen from the 14 templates listed by `npx solana-mobile@latest create --list-templates`. | Only official template with MWA actions plus Genesis Token and .skr hooks. | [Bootstrap outcome](https://github.com/nissan/reddi-afterhours/issues/2). |
| Repository name `reddi-afterhours` chosen by Nissan on 5 Dec. Hosting, push provider and other design choices deferred to the Design phase of each outcome. | Plan issues first, design from the required template. | Planning evidence. |

## Write the next checkpoint

Date and timezone · issue/scenario · actor, model/provider and role · stage · base/head or build ID · action and reason · alternative considered · evidence URL and class (planned, fixture, devnet, mainnet read, device observation, human observation) · measured time, cost, retries when available · blocker and owner · next action. Strip credential values, signing keys and private payloads.

## 31 December 2026 · project parked (Sydney)

Tracker #1 · Claude Code, Claude Fable 5.2 (Anthropic, cloud session, reasoning tier unknown), records only · stage Verify → parked · base `4557fbb` on `claude/project-thread-vm89ml`.

The owner said the hackathon has ended and asked for the code to be checked in and the documentation finalised. State found: `main` at `4557fbb`, the revision submitted on 13 December with release `v0.1.9`; no open pull requests; no uncommitted work in this checkout. A saved work-in-progress bundle for the gap-history capture (`ah-history`, `3bd7285`) was checked and is already in `main`. Added the [submission record](SUBMISSION.md), the [close-out retrospective](retrospectives/2026-12-long-tail-closeout.md) and a parked [handoff](../handoff/START-HERE.md). Nothing was built, deployed or changed in any hosted setting. Evidence class: repository review and project notes; no device or live run. The judging result, time and cost are unknown. Next action: the owner decides whether the backend keeps scanning and whether the dApp Store submission goes ahead.
