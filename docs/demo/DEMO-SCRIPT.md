# GapWatch demo script (v0.1.9, up to 3 minutes)

Status: **Draft** for Nissan's review (#11). The voiceover lines are written to be read aloud as they are.
`scripts/demo/voiceover.sh` turns each line into a draft audio clip in the Kokoro af_heart voice, `scripts/demo/record-shots.sh` records
the device shots on the Android emulator, and `scripts/demo/assemble.sh` cuts a 1920×1080 rough cut with
the draft voice, so the booth recording only has to replace the audio.

Tools: `ffmpeg` and `rsvg-convert` (`brew install ffmpeg librsvg`). `assemble.sh silent` makes a same-timing cut with no voice for reading live in the booth.

Record on the signed release (not a dev build) with Phantom or Solflare as the wallet, ideally while the board
reads AFTER HOURS, OVERNIGHT or WEEKEND and the numbers move (Tue–Sat 08:00–noon Sydney is US after-hours).
Use a wallet that has already been opened once in this emulator session, so its first request is not dropped.

Keep the developer test wallet (Fake Wallet) out of the video but installed for debugging: before
recording run `adb shell pm disable-user --user 0 com.solana.mobilewalletadapter.fakewallet` so the
wallet picker only offers real wallets, and afterwards `adb shell pm enable com.solana.mobilewalletadapter.fakewallet`.

| # | Shot | Screen (what to record) | Voiceover (draft) | Caption |
|---|------|-------------------------|-------------------|---------|
| 1 | 01-widget | Home screen: the GapWatch icon and the widest-gaps widget. Hold two seconds, then tap the widget; the app opens. | Last weekend, with Wall Street shut, a tokenized Nvidia share on Solana traded seven percent above Friday's close. Tokenized stocks trade around the clock. The real shares don't. GapWatch watches that gap from your phone. | Tokens trade 24/7. The shares don't. |
| 2 | 02-board | The board lands: session chip, the Widest gap now card, cards fading in with logos. Wait for a scan so a number rolls, then scroll far enough to show the length of the list and the CoinGecko attribution. | The board compares twenty-four stocks and every liquid Solana wrapper, from xStocks, Backpack, Ondo and Securitize, with the real share price. Both prices come from CoinGecko: on-chain pool prices on Solana, and the share price from its tokenized-stock data. The key stays on our server, never in the app. | 24 stocks, CoinGecko on-chain + share price |
| 3 | 03-signin | Tap the sliders icon: Alerts. Step the risk threshold and the fair-value band once each. Tap "Sign in with your wallet and save"; Phantom or Solflare opens through the Mobile Wallet Adapter; hold the visible sign-in prompt for three seconds, then approve the message. Back to "✓ Saved for …". | You set two lines: a risk threshold for drift either way, and a fair-value band, your own view of when a token is cheap enough to look at. Saving uses Sign In With Solana through the Mobile Wallet Adapter. It's a message signature: no transaction and no fee. | Sign In With Solana via MWA, no fee |
| 4 | 04-alert | Still on Alerts: tap "Send me a test alert". The notification drops in; open the shade, expand it, tap Snooze 1h. | Android schedules background checks. Real alerts wait for a qualifying gap. To see one right now, send yourself a test alert: today's widest gap, its session, and the CoinGecko attribution. Snooze quiets that stock for an hour. | Test alert · Snooze for one hour |
| 5 | 05-pins | Back on the board: type "tsm" in search, tap ☆ to pin Taiwan Semiconductor, clear the search, tap "★ Pinned" to show only pinned stocks, then tap it off and pull down to re-sort. | Search by ticker or name, and pin the stocks you care about. The board sorts by the widest gap and holds still while you browse. Your alerts follow your pins. | Search, sort, pin |
| 6 | 06-history | Scroll slowly through Tesla and Nvidia: gap bars, redemption labels, pool sizes, the folded line for unpriced wrappers, then hold on the hero card's "similar overnight gaps since …" line (how often the share caught up and how often the token gave back, from CoinGecko token history). | Not every gap means something. A thin pool is noise and is set aside. When redemption is open, arbitrage should close a gap. And GapWatch checks the history: across ninety-five similar overnight gaps, how often the share caught up, and how often the token gave it back. | Similar gaps, from CoinGecko history |
| 7 | 06b-guard | Before: the 10 Dec board still with SKHY at +82,474.46% in the hero (`docs/screenshots/skhy-82474-before.png`, 3 s). After: the board with the guard, hero on a real gap; search "Hynix" and hold on the folded line "Backpack Securities: price set aside: CoinGecko quoted $110,112.68 a token, +82,474% against the share, and no other liquid wrapper trades near it". | One night CoinGecko priced SK Hynix's Backpack token at a hundred and ten thousand dollars. No other wrapper traded near it, so GapWatch set the price aside and logged it. | Replay · an outlier is set aside |
| 8 | 07-holdings | On the board, tap "Connect wallet" on the What you hold card; approve in the wallet; the card lists the wallet's tokenized stocks, or says it holds none. | Connect a wallet and GapWatch reads what you hold straight from Solana mainnet, so an alert can tell you what a gap means for your position. | Reads your holdings on Solana mainnet |
| 9 | 08-act | Tap Act on a wrapper trading below the share. The Jupiter quote card fills in: You pay, You get, Against the share, Your band ceiling, Price impact. Hold on the result line. If the wallet's transaction prompt opens, reject it and hold on "Nothing was sent." | Act asks Jupiter for a live quote and checks it against your band again. If the discount isn't really there at the price you'd get, GapWatch says so and your wallet never opens. Nothing is signed unless you approve it in your wallet. | A live Jupiter quote, checked against your band |
| 10 | 09-diligence | On Tesla's TSLAx (a token Reddi-REDD has a brief for), tap Due diligence: the card composed by the Reddi-REDD agent appears. Scroll it once. | Want to know more about the token itself? One tap asks Reddi-REDD, our optional research agent for a due-diligence brief, built on CoinGecko data and checked on the phone before it is shown. | Due diligence on tap |
| 11 | 10-close | Back on the board as a scan lands and the numbers roll. | GapWatch: after-hours drift for tokenized stocks, built for Solana Mobile. We found it useful enough that we're keeping it and submitting it to the Solana dApp Store. Get the APK from the GitHub release. Data provided by CoinGecko. | github.com/nissan/reddi-afterhours |

## Shot checklist

- Run `adb shell pm disable-user --user 0 com.solana.mobilewalletadapter.fakewallet` first, and `pm enable` it again afterwards.
- The board must read live (not "Sample") for shots 2, 5, 6, 9 and 11; a sample board never offers Act.
- Shot 1's number is GapWatch's own record: Nvidia peaked 7.4% above Friday's close on Sunday 6 Dec. If a later weekend is used, change the line to match what the app recorded.
- Shot 7 (06b-guard) is a replay, not live: it was recorded on 10 Dec from the dev app against `skhy-gap/replay-server.mjs` (the 10 Dec 07:00 UTC SKHY reading). Build the clip on the Mac from the before still and the after recording: `ffmpeg -loop 1 -t 3 -i ~/code/reddi-afterhours/docs/screenshots/skhy-82474-before.png -i skhy-gap/after/03-skhy-after-recording.mp4 -filter_complex "[0:v]scale=1080:2400:force_original_aspect_ratio=decrease,pad=1080:2400:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30[a];[1:v]fps=30,setsar=1[b];[a][b]concat=n=2:v=1[v]" -map "[v]" -c:v libx264 -crf 18 video/06b-guard.mp4` (from `~/code/reddi-afterhours-captures`; the before still is Nissan's 10 Dec screenshot, committed in this repo). The live guard itself is in main d8b89c7 (#80).
- Shot 4 uses the test alert, so no threshold needs changing. Dismiss Android's own reminders from the shade first.
- Shot 9 needs no funds: with no fillable discount the app stops before the wallet. Never approve a swap; only ever reject the prompt.
- Shot 10 needs the live backend; skip the shot (and delete its row before `voiceover.sh`) if the card reports that the agent could not be reached.
- `record-shots.sh` turns on SystemUI demo mode (clock 21:30, full battery and wifi) for a clean status bar.
- Each shot is its own file `NN-name.mp4` under `~/code/reddi-afterhours-captures/video/`.

## Booth files

- `assemble.sh silent` writes `~/code/reddi-afterhours-captures/gapwatch-demo-silent.mp4`: the picture to read against.
- Record one clip per row as `~/code/reddi-afterhours-captures/voiceover/NN-booth.m4a` (01 to 11), then
  `assemble.sh booth` writes `gapwatch-demo-booth.mp4`, the submission cut.


## Full-length edit and release checks

For the December 11 takes, run `V019_TAKES=1 bash scripts/demo/assemble.sh draft` in a fresh
capture directory with the original video and voiceover folders. This selects the five .v019.mp4
clips and holds the sign-in sheet and notification. Leave the option off for new recordings.
Keep all eleven shots. Aim for 2:58 with a short encoding margin. Use the extra time on the wallet
prompt in shot 3, the expanded test notification in shot 4 and the history in shot 6. For the v0.1.9
history take, hold on TSMx long enough to read 95 similar gaps, 68 share catch-ups and 27 token
reversals. Match the narration to the actual take. The test notification demonstrates the local
actions. It does not time a background scan.

Before publishing, install the linked APK on a clean test device. Record the build, wallet and OS.
Reject sign-in once and check that nothing was saved, then retry and approve, reopen and verify
the thresholds. Try notification permission denied and allowed. Verify the final video signed out
and add its public link to the README. Keep this evidence separate from the older wallet matrix.
