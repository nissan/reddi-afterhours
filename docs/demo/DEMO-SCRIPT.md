# GapWatch demo script (draft, 2 min 50 s)

Status: **Draft** for Nissan's review (#11 Design step). The voiceover lines are written to be read
aloud as they are; `scripts/demo/voiceover.sh` turns each one into a draft audio clip for the booth.
Record the device shots on the Android emulator (`adb shell screenrecord`) with Fake Wallet installed,
ideally in a live after-hours window (Tue–Fri 8–noon Sydney).

| # | Time | Screen (what to record) | Voiceover (draft) |
|---|------|-------------------------|-------------------|
| 1 | 0:00–0:15 | Home screen with the GapWatch widget showing three gaps, then tap it. | Tokenized stocks trade on Solana around the clock. The real shares don't. GapWatch tells you, on your phone, when the token has drifted from the share. |
| 2 | 0:15–0:40 | Gaps board: session badge (After hours / Weekend), Tesla card with xStocks, Backpack, Ondo, Securitize rows. | Each row is one issuer's Solana token for the same stock. We compare its CoinGecko on-chain price with the real share price from CoinGecko's underlyings data, scaled by the token's own on-chain multiplier. |
| 3 | 0:40–1:00 | Tap a row: redemption label, pool size, "Thin pool: noise" and "Market closed" examples. | Not every gap means something. A thin pool is noise, Securitize isn't quoted overnight, and if xStocks redemption is open, a big gap is unusual, because arbitrage should close it. |
| 4 | 1:00–1:25 | Options icon → Alerts: move the risk threshold and fair-value band steppers (haptics), turn on the fingerprint lock. | You set two lines. A risk threshold for drift either way, and a fair-value band: your own view of when a token is cheap enough to look at. The fingerprint lock keeps someone else from changing them. |
| 5 | 1:25–1:55 | Tap "Sign in with your wallet and save": Fake Wallet opens via Mobile Wallet Adapter, approve the sign-in, back to "Saved for …". | Saving uses Sign In With Solana through the Mobile Wallet Adapter. It's a message signature: no transaction and no fee. The server checks the signature, so your alerts belong to your wallet. |
| 6 | 1:55–2:20 | Lock screen: a risk notification arrives; expand it, tap Snooze 1h. | When a wrapper crosses your line, the alert lands on the lock screen with the gap, the session and the CoinGecko attribution. Snooze quiets that stock for an hour. |
| 7 | 2:20–2:35 | Long-press the app icon: Widest gap now, Pause alerts 1h. | Long-press for the widest gap right now, or pause everything for an hour. |
| 8 | 2:35–2:50 | Back on the board, the CoinGecko link, then the GitHub repo and the APK release. | GapWatch: after-hours drift for tokenized stocks, built for Solana Mobile. Data provided by CoinGecko. |

## Shot checklist

- Fake Wallet installed and set to devnet before recording shot 5.
- Board origin must read live (not "Sample") for shots 2, 3 and 6; a sample board never sends alerts.
- To force shot 6 on demand, lower the risk threshold below the current widest gap, then pull to refresh.
- Keep each shot as its own file: `NN-name.mp4` under `~/code/reddi-afterhours-captures/video/`.
