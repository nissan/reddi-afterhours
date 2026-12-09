# GapWatch demo script (v0.1.3, about 2 min 45 s)

Status: **Draft** for Nissan's review (#11). The voiceover lines are written to be read aloud as they are.
`scripts/demo/voiceover.sh` turns each line into a draft audio clip in the Kokoro af_heart voice, `scripts/demo/record-shots.sh` records
the device shots on the Android emulator, and `scripts/demo/assemble.sh` cuts a 1920×1080 rough cut with
the draft voice, so the booth recording only has to replace the audio.

Tools: `ffmpeg` and `rsvg-convert` (`brew install ffmpeg librsvg`). `assemble.sh silent` makes a same-timing cut with no voice for reading live in the booth.

Record on the signed release (not a dev build) with Phantom or Solflare as the wallet, ideally while the board
reads AFTER HOURS or OVERNIGHT and the numbers move (Tue–Sat 08:00–noon Sydney is US after-hours).

Keep the developer test wallet (Fake Wallet) out of the video but installed for debugging: before
recording run `adb shell pm disable-user --user 0 com.solana.mobilewalletadapter.fakewallet` so the
wallet picker only offers real wallets, and afterwards `adb shell pm enable com.solana.mobilewalletadapter.fakewallet`.

| # | Shot | Screen (what to record) | Voiceover (draft) | Caption |
|---|------|-------------------------|-------------------|---------|
| 1 | 01-widget | Home screen: the GapWatch icon and the widest-gaps widget. Tap the widget; the app opens. | Tokenized stocks trade on Solana around the clock. The real shares don't. GapWatch tells you, on your phone, when a token has drifted from its share. | Tokenized stocks vs the real share, 24/7 |
| 2 | 02-board | The board lands: session chip, the widest-gap card, cards fading in, logos. Wait for a scan so a number rolls. | The board compares every issuer's Solana token, from xStocks, Backpack, Ondo and Securitize, with the real share price. Both prices come from CoinGecko: on-chain pool prices on Solana, and the share price from CoinGecko's underlyings data. | Live board, CoinGecko on-chain + share price |
| 3 | 03-rows | Scroll slowly through Tesla and Nvidia: the gap bars, redemption labels, pool sizes, then the folded line for Ondo and Securitize, and the CoinGecko attribution. | Not every gap means something. A thin pool is noise and is set aside. Securitize isn't quoted overnight, so it reads market closed. And when xStocks redemption is open, a big gap is unusual, because arbitrage should close it. | Context, not just a number |
| 4 | 04-alerts | Tap the sliders icon: Alerts. Step the risk threshold and the fair-value band up and down. | You set two lines. A risk threshold for drift either way, and a fair-value band: your own view of when a token is cheap enough to look at. | Your thresholds |
| 5 | 05-save | Tap "Sign in with your wallet and save". Phantom or Solflare opens through the Mobile Wallet Adapter; approve the message. Back to "✓ Saved for …". | Saving uses Sign In With Solana through the Mobile Wallet Adapter. It's a message signature: no transaction and no fee. The server checks the signature, so your alerts belong to your wallet. | Sign In With Solana via MWA, no transaction |
| 6 | 06-alert | A gap alert drops in; open the shade, expand it, tap Snooze 1h. | When a token crosses your line, the alert lands with the gap, the session and the CoinGecko attribution. Snooze quiets that stock for an hour. | Alerts with the app closed |
| 7 | 07-shortcuts | Home screen: long-press the GapWatch icon to show Widest gap now and Pause alerts 1h; tap Widest gap now. | Long-press the icon for the widest gap right now, or pause everything for an hour. | Built for the phone |
| 8 | 08-close | Back on the board as a scan lands and the numbers roll. | GapWatch: after-hours drift for tokenized stocks, built for Solana Mobile. Get the APK from the GitHub release. Data provided by CoinGecko. | github.com/nissan/reddi-afterhours |

## Shot checklist

- The board must read live (not "Sample") for shots 2, 3, 6 and 8; a sample board never sends alerts.
- Shot 6 on demand: lower the risk threshold on the device below the current widest gap (do not save), wait up to a minute for the alert, then set it back.
- Dismiss Android's own reminders (screen lock, photos) from the shade before shot 6.
- `record-shots.sh` turns on SystemUI demo mode (clock 21:30, full battery and wifi) for a clean status bar.
- Each shot is its own file `NN-name.mp4` under `~/code/reddi-afterhours-captures/video/`.
