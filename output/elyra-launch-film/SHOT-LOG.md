# Elyra launch film: shot log

"What would change your mind?" · 55 s · 3,300 frames at 60 fps · 144 BPM.
Frames are film frames (start-inclusive, end-exclusive). The vertical edit
(1080 × 1920) uses the same takes at the same frames, recomposed.

**Everything on screen is real Elyra UI**, captured on 30 November 2026
between 19:35 and 19:53 UTC on the demo account:

- **Web:** the live site, https://try.getelyra.xyz, production `d013fdd`. Driven headless by Playwright 1.65 / Chromium 1255 at a 1920 × 1080 viewport. Stills and frame-by-frame sequences are 2x (3840 × 2160); screencasts are 1x.
- **Phone:** the Solana Seeker (Android 16), Elyra 1.0.1. Recorded natively with scrcpy 5.0.1 over USB at 1200 × 2670, ~60 fps.

Nothing in a capture is repainted. The changes made to captures are:

- The header's account chip (a truncated wallet address) is blurred wherever it is in frame.
- Phone takes are cropped to the app area; the handset model redraws a clean status bar.
- Waiting time is cut, and some takes are retimed (stated per shot).

Lime brackets, titles and the handset model are film graphics. Source paths
are under `output/elyra-launch-film/captures/` (lossless originals; the
Remotion project reads conformed copies in `marketing/elyra-launch-film/public/captures/`).

| # | Frames | Time | Shot | Source | Captured (UTC) | Treatment |
|---|---|---|---|---|---|---|
| 1 | 0–100 | 0:00.00–0:01.67 | Inside the SOL 1h chart: one click engages it (the site's scroll guard), the crosshair travels once | `web/w01-crosshair-2x.mp4` (176 frames, one screenshot per frame) | 19:36 | Played at 1.25× so the move lands before the cut; push-in from the 2x source |
| 2 | 100–200 | 0:01.67–0:03.33 | Ask Elyra's composer, focused, caret blinking | `web/w01-composer-wait-2x.mp4` laid over `web/w01-workspace.png` | 19:36 | 2x burst over the 2x still of the same layout |
| 3 | 200–269 | 0:03.33–0:04.48 | The desktop revealed; the question typed | `web/w02-type-2x.mp4` (one key a frame) over `web/w02-workspace.png` | 19:37 | Typing played at ~2× |
| 4 | 269–450 | 0:04.48–0:07.50 | Sent; the team at work; the answer streaming into its sources | `web/w02-answer-2x.mp4` (2x panel burst, 29 s) over `web/w02-workspace.png` | 19:37:00–19:37:30 | Waiting cut. Shown: take seconds 0.4–1.1 (the send), 7.4–8.5 at 1.6× (Research reading the market), 21.7–22.6 at 1.25× (first words), 24.8–27.25 at 2.6× (last lines, sources) |
| 5 | 450–600 | 0:07.50–0:10.00 | "Chart level worth watching: the 4H SMA20/50 cluster near $71.1–71.2 …" and "Sources · Pyth · Binance · Alternative.me · Hyperliquid", enlarged and held 2.5 s | `web/w02-answer.png` | 19:37:46 | 2x still |
| 6 | 600–700 | 0:10.00–0:11.67 | The level on the desktop: decision brief, "Pivot at $71.1333" | `web/w01-workspace.png` | 19:35:57 | 2x still |
| 7 | 700–790 | 0:11.67–0:13.17 | Strategies beside the chart: Run backtest → result | `web/w03-backtest-1x.mp4` | 19:49 | Retimed 1.36× (click 2.80 s → result 4.10 s lands on frame 775) |
| 8 | 790–850 | 0:13.17–0:14.17 | Backtest result: SOLUSDT · 1d · last 365 days, Return −15.3%, Buy and hold −46.7%, 1 trade, "Too few trades to judge" | `web/w03-backtest-result.png` | 19:49 | Window over the backdrop. The library's first strategy, unchanged except market = SOLUSDT; not chosen for its result |
| 9 | 850–930 | 0:14.17–0:15.50 | The header switch: Live → Paper; the paper band arrives | `web/w04-paper-switch-1x.mp4` | 19:51 | The switch shows Paper on frame 900 (0.4 s after the click: the server's answer). Wallet chip blurred |
| 10 | 930–962 | 0:15.50–0:16.03 | The chart's Trade button; the ticket opening | `web/w04-ticket-1x.mp4` | 19:51 | Wallet chip blurred |
| 11 | 962–1200 | 0:16.03–0:20.00 | The ticket on the paper account, ready: size 100, 2×, take-profit 4%, stop-loss 2%, est. TP $73.1449 / SL $68.9250 | `web/w04-ticket.png` | 19:51:49 | 2x still. **Nothing placed** |
| 12 | 1200–1375 | 0:20.00–0:22.92 | Portfolio: total $15.46; Holdings: Solana · SOL 100.0% · 0.22 SOL | `web/w05-portfolio-scrolled.png` | 19:39 | 2x still |
| 13 | 1375–1550 | 0:22.92–0:25.83 | Scout · Smart money: SOL · Opening shorts · 4 wallets · 1 against · $253K | `web/w07-scout-1x.mp4` (0.5 s), `web/w07-scout-smart.png` | 19:40 | Public cohort data, read live |
| 14 | 1550–1650 | 0:25.83–0:27.50 | The Desk: "Will SOL close higher in 24 hours?" — 46.8%, members 3 points apart, the chair's memo | `web/w08-desk-memo-in-view.png` | 19:47:50 (convened 19:40) | A real session (8 voting members); research only |
| 15 | 1650–1700 | 0:27.50–0:28.33 | Desktop SOL 1h chart framed on its prior-day pivots; the frame closes into the Seeker silhouette | `web/w09-match-chart.png` | 19:41:58 | Shot signed out in a separate browser (the chart and pivots are public); no header in frame |
| 16 | 1700–1950 | 0:28.33–0:32.50 | **Match cut** to the Seeker's SOL 1H screen (same minute): "P $71.1333" on the same spot and size; pull back to the handset | `phone/p01-sol-chart-raw.mp4` | 19:41:55–19:42:10 | Desktop 1.92× zoom against phone 0.8× scale, so the type matches |
| 17 | 1950–2200 | 0:32.50–0:36.67 | SOL's decision brief on the phone (price structure: "between S1 $69.3767 and Pivot $71.1333") | `phone/p02-brief-raw.mp4` | 19:46 | 1.3×. The web conversation does not appear in the app, so the brief's other branch applies |
| 18 | 2200–2550 | 0:36.67–0:42.50 | The SOL price-alert sheet: the app's suggestion, the number pad, then **Rises above · 71.1333**, held | `phone/p03-alert-raw.mp4` | 19:48 | 4 s of typing hidden under the pad cut. **Never set**: the sheet was closed without "Set alert" |
| 19 | 2550–2700 | 0:42.50–0:45.00 | Research on the phone: a saved report (NVIDIA Q2 FY2027, "Verified with warnings") | `phone/p05-research-raw.mp4` | 19:52 | |
| 20 | 2700–3000 | 0:45.00–0:50.00 | Terminal and handset together | `web/w05-portfolio-scrolled.png`, `phone/p03-alert-raw.mp4` | 19:39 / 19:48 | Wallet chip blurred |
| 21 | 3000–3300 | 0:50.00–0:55.00 | End card: emblem, Elyra, "Live on Solana dApp Store", the official badge, the handset's SOL screen, getelyra.xyz | `mobile/assets/dapp.png`, `mobile/assets/images/elyra-emblem.png` (unmodified), `phone/p01-sol-chart-raw.mp4` | — | Live wording: listing confirmed in the Seeker's dApp Store (`phone/evidence-dapp-store-listing.png`) |

## Not used, and why

- **Phone Portfolio take** (`p04-portfolio-raw.mp4`): it shows "Portfolio value $0.00" while the desktop account shows $15.46. The phone appears to be on a different (empty) account or wallet, so cutting between them would contradict itself.
- **Phone Elyra tab:** the desktop conversation does not appear in the app (fresh "Ask about crypto."), so no same-conversation shot exists to show.
- **The 1x screencast of the Ask run** (`w02-ask-1x.mp4`): the panel burst's clipped screenshots leaked into it. The 2x panel burst of the same run is used instead.
- **The November 2026 Seeker footage** (`output/launch-video-45s/`): SOL was $93 then, so it could not meet the desktop at the match cut. None of it is in this film.

## Account state

- The demo account's trading switch was on **Live** before filming. It was moved to Paper for shots 9–11, then returned to Live.
- The paper account already existed ($99,997.50), so none was created.
- No order, alert, preference or transaction was saved, sent or signed.
- The phone's alert sheet still holds the unsaved draft value 71.1333.
- The phone's chart interval was moved from 4H to 1H to match the desktop.

## Rights

- **Product UI:** Elyra's own.
- **Market data shown:** Pyth, Binance, Hyperliquid, Alternative.me and TradingView, as displayed by the product.
- **Score and sound design:** original, synthesised in code for this film (`marketing/elyra-launch-film/audio/score.mjs`). No samples or licensed music.
- **Voice:** the owner's supplied recordings, used unedited apart from slicing line 02 at its pause, level and EQ.
- **Fonts:** Fustat (OFL 1.1), General Sans and DM Serif Display (the app's own files).
- **Badge and emblem:** Elyra's brand files, drawn at their original proportions with no effect.
