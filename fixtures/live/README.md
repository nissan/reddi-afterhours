Real GapWatch scan windows exported from `gapwatch.scans` with `scripts/capture/export-scans.sh`
(issue #12). Each file is a JSON array of `{ at, warnings, payload }`, one scan per 5 minutes,
where `payload` is the board `/quotes` served at that time. Data provided by CoinGecko.
See [docs/CAPTURE.md](../../docs/CAPTURE.md).
