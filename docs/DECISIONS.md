# Decisions log

Choices made during the autonomous build (from 6 Dec 2026). Each row says who decided, whether it was a default taken after the 5-minute window, and what to review after the demo.

| Date (Sydney) | Decision | Decided by | Alternatives | Review after demo |
|---|---|---|---|---|
| 6 Dec 09:05 | Backend runs in reddi-redd's existing Supabase project (Singapore), in a separate `gapwatch` schema with its own role; Edge Functions + pg_cron. No Vercel project. | Nissan (decision card) | New free Supabase project (recommended); Vercel functions on the Redditech team | Move to its own project if the entries need full separation, or if the schema share complicates reddi-redd migrations. |
| 6 Dec 09:10 | Gap engine is one dependency-free TypeScript file imported by both the app and the Deno backend; `allowImportingTsExtensions` enabled so Deno-style `.ts` imports type-check. Tests use Node's built-in runner with type stripping. | Builder | Separate package; Jest | None. |
| 6 Dec 09:10 | `sharesPerToken` is an input, not derived inside the engine: whether CoinGecko quotes a Token-2022 token per raw or per UI unit is unverified. reddi-redd assumed per raw token. | Builder | Hard-code reddi-redd's assumption | Verify against a live capture (#12) and set the conversion in the backend. |
| 6 Dec 09:10 | Issuer redemption windows: xStocks open on weekdays (24/5), Ondo always open, Backpack "unknown" on weekdays and closed at weekends, Securitize closed (conversion only where the company opts in) and quoted only in pre, regular and after-hours. | Builder, from docs/PITCH.md sources | — | Recheck issuer docs before submission. |
| 6 Dec 09:40 | App name shown on the phone is "GapWatch"; Android package `tech.reddi.afterhours` (Nissan's 5 Dec card); URL scheme left as the template's `reddi-afterhours`. | Builder, applying Nissan's choice | Keep the template's `com.anonymous.reddi_afterhours` | The package is permanent once on the dApp Store. |
| 6 Dec 09:40 | When the backend URL is not configured or before the first live load, the board shows a real CoinGecko capture from 5 Dec (Tesla, weekend), labelled "Sample capture" with its time, never presented as live. | Builder | Empty state | Remove once the backend is live, or keep as the offline fallback. |
