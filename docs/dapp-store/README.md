# Solana dApp Store listing assets

| Asset | File | Made by |
| --- | --- | --- |
| 512×512 icon | `icon-512.png` | `python3 scripts/brand/make-icons.py <out>` |
| 1200×600 banner | `banner-1200x600.png` | `python3 scripts/brand/make-banner.py <out> [board-screenshot.png]` |
| 4–8 screenshots | `screenshots/` (1080×2400, from the signed release on an emulator) | `adb exec-out screencap -p` with SystemUI demo mode for a clean status bar |

The app icon set in `assets/images/` comes from the same `make-icons.py`: two candles with a gap between them
(the share price and its token on Solana) and a crescent for after hours, in the app's dark palette.
Issuer names appear as text only; no issuer trademarks are used.
