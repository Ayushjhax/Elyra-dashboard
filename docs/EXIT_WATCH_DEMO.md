# Exit Watch: a demo in under three minutes

This is the recording script for Exit Watch. It runs to about 2:45. Every
figure on screen must come from a live run or a real saved record. Don't
edit numbers into the footage, and don't read out a figure the screen isn't
showing.

## Before you record

- [ ] Migrations `0038`–`0041` are applied in production (Supabase SQL
      editor, in order). Without them the signed-in tabs say they "aren't set
      up on this server yet".
- [ ] A demo account is signed in on https://try.getelyra.xyz, with a
      Solana wallet that holds one token worth a few dollars plus a little
      SOL for fees.
- [ ] That holding has **two saved checks** taken at least an hour apart.
      Run each one and press **Save to history**, so the comparison has
      something to show.
- [ ] That holding has **one real sale** from Exit Watch with a **verified**
      receipt. Sell a small size: **Sell a size → Review swap**, then sign in
      the wallet. The money is real, so keep it to a few dollars.
- [ ] The deployed site shows **NVDAX** in the Demo tab. It came after
      `7af8b56`, so it needs a deploy.
- [ ] Browser at 1470×830 or 1920×1080, signed-out tab and signed-in tab
      both open, browser notifications off.

## Script

| Time | Screen | Say |
|---|---|---|
| 0:00–0:15 | `try.getelyra.xyz/exit-watch`, signed out, Demo tab | "A price tells you what a token is worth. It doesn't tell you what you'd get for selling yours. Exit Watch does, at every size, with nothing to install." |
| 0:15–0:45 | Open the **GOAT** sample → **Run exit check**. Point at the curve, the dashed tolerance line, then **Largest passing size**. | "Jupiter quotes the sale at 10, 25, 50, 75 and 100 percent. CoinGecko's price for the same tokens is the benchmark. The full exit is this many basis points short, and this much of the position is the most that stays inside a one-percent tolerance." Read the figures off the screen; they move. |
| 0:45–1:00 | Scroll to **Pool evidence**, then to **Sources**. | "Why: CoinGecko's top pools, with their reserves and the last hour's trading. Every number names its source and time, with CoinGecko's attribution beside it." |
| 1:00–1:20 | **All samples** → **NVDAX** → **Run exit check**. Point at the flat curve, then **The share behind it**. | "The same check on a tokenized Nasdaq share. Its benchmark is CoinGecko's on-chain price for the token, and the curve is flat: market makers quote every size. Below it, how many NVIDIA shares this position stands for, and the share's own price with its source, time and session. That's a reference, not the benchmark." If the curve isn't flat on the day, drop that clause. |
| 1:20–1:30 | **Size a buy** tab → GOAT → **Size this buy**. | "Before entering: buy, then sell straight back. At fifty thousand USDC the round trip loses this much." |
| 1:30–1:55 | Signed-in tab → **Your wallet** → the holding → **History** → **Compare** the two saved checks. | "Signed in, it reads my own wallet. Two real saved checks of this holding, compared size by size: the exit got this much better or worse, and the pools explain why." |
| 1:55–2:35 | **Receipts** tab → the verified receipt → its **Solscan** link. | "This sale was signed in my wallet through Elyra's guarded swap. The receipt comes from the chain: the transaction is the order Elyra built, exactly this much left the wallet, and this much USDC arrived. CoinGecko's benchmark, Jupiter's quote and the USDC received sit side by side. The network fee and any tip are shown separately." |
| 2:35–2:45 | Back to the Demo tab. | "Exit Watch: what leaving would cost, before you need to leave. try.getelyra.xyz/exit-watch." |

**Optional, if there is time and a funded wallet.** Between 1:55 and 2:35,
sign a new small sale live: **Sell a size → Review swap → sign**. Then show
**Sale sent** and its receipt turning from pending to verified. Cut the wait
in the edit and say that you cut it.

## Don't

- Don't call a sample a real position. The sample quantities are
  illustrative; the market behind them is live.
- Don't call NVDAX the share. It is a token issued against the share, its
  issuer does not offer it to US persons, and the share's price on screen is
  a reference, not the benchmark.
- Don't present an indicative quote as a price you would get. A swap is
  quoted again for your wallet when you make it.
- Don't show a receipt that is not `verified` as proof of a fill.
- Don't show the wallet's seed phrase, Privy's export screen or any API key.
