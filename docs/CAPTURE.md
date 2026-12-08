# Live capture runbook (issue #12)

The backend stores every scan in `gapwatch.scans` (since 6 Dec 2026), so a capture is an export of
a past window, not a script that has to be awake at the right time. Exports run on Nissan's Mac,
which can reach the database; cloud sessions cannot.

## Windows (Sydney time, December, US on EST)

| Window | New York | Sydney | UTC export range |
|---|---|---|---|
| A US after-hours session | Tue–Fri 16:00–20:00 ET | Wed–Sat 08:00–12:00 | e.g. `2026-12-09T21:00:00Z` to `2026-12-10T01:00:00Z` |
| Weekend 12–13 Dec through Monday's open | Fri 11 Dec 15:30 ET to Mon 14 Dec 10:30 ET | Sat 12 Dec 07:30 to Tue 15 Dec 02:30 | `2026-12-11T20:30:00Z` to `2026-12-14T15:30:00Z` |

The weekend export includes the last regular scans on Friday, so the closed period has an anchor,
and the scans around 10:00 ET Monday, so the #14 outcome can be read.

## Steps

1. Export (the database URL comes from the environment and is never printed):
   ```bash
   GAPWATCH_DB_URL="$(op read 'op://…/gapwatch db url')" \
     scripts/capture/export-scans.sh 2026-12-11T20:30:00Z 2026-12-14T15:30:00Z fixtures/live/2026-12-12-weekend.json
   ```
2. Summarise with the app's own engine and paste the output into the PR and issue #12:
   ```bash
   node --experimental-strip-types --no-warnings scripts/capture/summarise.mjs fixtures/live/2026-12-12-weekend.json
   ```
3. Commit the fixture and the summary under `fixtures/live/`.

## What the summary answers

- SC-011-01: timestamps, prices and gaps for every wrapper across the window.
- Whether CoinGecko's share price (`/derivatives/underlyings`) moved outside the regular session.
- Each issuer's redemption and quoted state at the last scan.
- For a window that spans a regular open: each wrapper's peak gap, its gap 30 minutes after the
  open, whether it closed and which side moved (the #14 record), and whether Sunday-evening gap
  directions matched Monday's open better than a coin flip (the Bitquery baseline).

The fixtures hold the same public board `/quotes` serves: prices, pool sizes and CoinGecko times.
No keys, wallets or watchlists.
