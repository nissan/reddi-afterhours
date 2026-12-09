# reddi-afterhours delivery contract

On **begin**, resume, or a new actionable ask, read [the handoff](handoff/START-HERE.md), [the delivery tracker](https://github.com/nissan/reddi-afterhours/issues/1), and the live candidate issue, comments, open pull requests and checks. Start from the actual Git revision. Identify the request, role, current claim and owner. Reuse an existing outcome or record a new bounded outcome before building. A status enquiry alone needs no ticket.

## Claim work across models

Claude, Codex and other authorised sessions use this same contract. State your actual harness/model/provider and reasoning tier when known. Record unknown settings as unknown. A model choice grants no deployment or spending authority.

1. Read the issue’s founding hypothesis, user story, use case, Gherkin, readiness and proof. Verify dependency evidence, including partial milestones in `planning/graph.json`. Human scenario confirmation and observed user preference are distinct from an agent's proposed tests.
2. Before editing, claim the issue in GitHub with role, branch/worktree, base SHA, bounded owned paths and first proof. Read the claim back and recheck competing claims/PRs. Pick another unclaimed scope when a builder already owns the branch. Coordinate shared files with their owner.
3. Append a working entry to `planning/intake.json` for this change. Map each ask once to the exact SHA-256 of the UTF-8 issue body read back, or an explicit disposition. Preserve history. Run `python3 -B scripts/intake.py --base <full-base-sha>` before delivery. Use `--live` with authorised GitHub access. Refresh affected local mirrors when the issue contract changes.
4. Use **Plan → Design → Build → Review → Deploy → Verify**. Plan fixes the outcome and evidence. Design records interfaces, alternatives and failure cases. Build on the claimed branch and link scenarios to checks. Review the full diff and negative paths on the final SHA; re-review after edits. Deploy only to the authorised environment and record its identity. Verify from the user’s entry point. For docs, replay from a fresh checkout.
5. Run `python3 -B scripts/check.py`. Report exact SHA, command/output, CI link, evidence class, limitations and next action. A separate reviewer can work on request. The reviewer leaves findings on the PR with severity, scenario and supporting evidence. The builder owns fixes. Escalate critical/high findings and rerun; bound remaining findings in issues.
6. At a phase change, failure, block or handoff, use the checkpoint format in [the journal](docs/JOURNAL.md). At round end use [the retrospective](docs/RETROSPECTIVES.md). Update the issue/PR first, then bring durable milestones into the repository. No automatic blog publication.

## Authority and source of truth

GitHub issues hold agreed or draft outcomes and live status. `planning/graph.json` owns machine-readable dependencies and the versioned contract snapshot. `docs/issues/` is generated from that snapshot. Use `python3 scripts/outcomes.py refresh` after reading changed live issues, review the diff and include the refreshed snapshot in the same change. New outcomes also need a graph entry and explicit prerequisites. Git evidence proves code state; receipts and explorer transactions prove different parts of a payment. Keep secrets, raw private payloads, unpublished keys and signers out of logs.

The owner controls scenario/product acceptance, merge, deployment, signing keys, store submission and publication. A review or a request to plan never implies those actions. Keep the judge wallet flow on devnet; mainnet use is read-only unless the owner authorises otherwise. Keep the CoinGecko key out of the APK and the repository. Scope and evidence take priority over model preferences.

[Workbench delivery practices](https://github.com/nissan/reddi-workbench/blob/c6b770f11cf57917e5231b24d01502d8a06f7cad/docs/DELIVERY-PRACTICES.md) · [Pinned intake contract](https://github.com/nissan/reddi-workbench/blob/c6b770f11cf57917e5231b24d01502d8a06f7cad/docs/CHAT-INTAKE.md)

<!-- workbench:discretion:begin (managed by scripts/adopt.py; edit planning/adoption-rules.json) -->
## What the builder decides without asking (Workbench adoption)

- Reconciling each new or expanded actionable chat request with a read-back outcome issue before implementation; reuse existing outcomes and preserve prior authorization.
- Reviewing its own work as a build step: whole diff re-read, checks and negative cases run, each claim checked against a result.
- Which additional checks to run beyond the required ones, and in what order.
- Closing an issue whose acceptance is already met on the default branch, with the commit, command and output as evidence.
- Picking the smallest issue marked Ready when none is assigned.
- Fixing CI failures and merge conflicts on its own pull request.
- Regenerating generated files, mirrors and manifests with the repository's own tooling.
- Choosing the model and effort for its own subagents within the approved providers.

Still needs the owner:

- Merging, unless this repository gives standing merge authority.
- Deploying, spending, changing settings, handling credentials, sending anything outside the repository, and any destructive or irreversible action.
- Anything behind a denied, failed or timed-out control: that is a stop.
<!-- workbench:discretion:end -->

## Product boundaries

reddi-afterhours is the Seeker Mobile track entry for the CoinGecko Long Tail hackathon. It is a separate product from [reddi-redd](https://github.com/nissan/reddi-redd) (AI Agents track) and must not depend on its code at runtime. One exception to the agent boundary, decided by the owner on 9 Dec 2026 (#65): the optional due-diligence card may be composed by Reddi-REDD's agent, fetched through the GapWatch backend and validated on the device with the vendored shared catalog; the board, alerts, widget and wallet actions must keep working without it. The app starts from the official Solana Mobile `expo-kit-wallet` template, scaffolded with `npx solana-mobile@latest create`; the first commit is that untouched scaffold. Wrapped web apps, PWAs and the webshell are excluded by the track. APK builds need JDK 17 and the Android SDK: build on the owner's Mac or in GitHub Actions, not in a cloud sandbox that lacks them.
