# Why reddi-afterhours exists

**Tokenized stocks on Solana trade around the clock, but the machinery that ties them to the real share does not.** When that machinery is idle, the onchain price can drift from the share. reddi-afterhours watches that drift and tells a holder whether it is a risk to act on or a price worth buying at.

## They are backed, not synthetic

- **xStocks (Backed):** "Each xStock is backed 1:1 by the underlying stock", held with depositary institutions. Holders have no voting rights; dividends are reinvested into more of the same token, which is why mints carry a Token-2022 scaled UI multiplier. Holders can redeem with Backed for a fee, subject to eligibility. ([Kraken xStocks risk disclosure](https://www.kraken.com/uk/legal/xstocks))
- **Ondo Global Markets:** tokens are "fully backed with the underlying asset (together with any cash in transit)", over-collateralised, with a security agent and daily attestations. They give economic exposure only, not a right to the shares. Minting and redemption are for KYC'd, eligible non-US investors. ([Ondo docs](https://docs.ondo.finance/ondo-global-markets/overview))
- **Backpack and Securitize** wrappers also exist on Solana; their redemption terms are still to be checked from the issuers' own documents.

So there is real liquidity behind each token, but it is reachable only by eligible accounts, only through the issuer, and only when the issuer can trade the share.

## Why the gap opens after hours

1. Arbitrage needs the primary market. A gap closes when an eligible trader mints or redeems with the issuer and hedges in the stock. Backed's xStocks are sold by venues such as Kraken 24/5. Ondo moved from a 24/5 schedule to 24/7 instant minting and redemption in June 2026, with pauses between sessions, at corporate actions and at risk limits ([Crypto Briefing](https://cryptobriefing.com/ondo-24-7-minting-tokenized-stocks-etfs/)).
2. Onchain pools never close. Over weekends, holidays and overnight, Solana DEX pools keep trading on thin liquidity with no redemption pull, so the price can float.
3. At the next open, arbitrage resumes and the price usually moves back toward the share.

## What the app turns that into

| Signal | When it fires | Why it matters |
| --- | --- | --- |
| Risk | Gap beyond the user's threshold on a liquid pool, or the wrapper is paused | A holder may be marked well below the share, or unable to exit at fair value |
| Buy-in | Token at or below the user's range on a pool with at least $10k liquidity | A chance to buy the same exposure cheaper than the share, if the gap closes at the open |
| Noise | Gap on a pool under $10k, or a wrapper with no CoinGecko price | One small trade can move a thin pool; acting on it is a trap |
| Issuer note | Issuer's redemption window, pause status and terms shown beside the gap | The gap means something different when redemption is open (24/7 Ondo) than when it is not |

## Honest limits

- A gap is not free money. After an earnings release the token can be right and the last close wrong: the onchain price is doing early price discovery. Alerts say "cheaper than the reference", never "guaranteed".
- The token is a claim on the issuer. Issuer insolvency, a pause or a depositary failure can stop redemption ([Kraken disclosure](https://www.kraken.com/uk/legal/xstocks)).
- Redemption is not open to everyone; many holders can only sell onchain.
- Whether CoinGecko's underlying reference updates outside regular hours is still being measured (#12). Until then, the gap is labelled against the last close with its timestamp.

## Story for the 3-minute video

1. 0:00–0:20 · The problem: "Tesla closed at X. On Solana, TSLAx is trading at Y at 9 pm. Is that a risk or a bargain?"
2. 0:20–0:50 · Why it happens: backed 1:1, but redemption needs the issuer and the market; pools never sleep.
3. 0:50–1:40 · The app: connect and sign with Mobile Wallet Adapter, the gap board with CoinGecko attribution, set a risk threshold and a buy-in range.
4. 1:40–2:30 · An alert lands on the lock screen; the widget shows the widest gaps; a thin pool is labelled noise.
5. 2:30–3:00 · What CoinGecko powers (RWA prices, underlying reference, liquidity) and why it only makes sense on a phone.

Sources read 5 Dec 2026. Claims about Backpack and Securitize stay open until their issuer documents are read.
