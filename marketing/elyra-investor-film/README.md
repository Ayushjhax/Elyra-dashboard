# Elyra investor film

A private, 72-second, web-first product film for investors: the shipped web
platform family by family, the native app revealed on a Solana Seeker at
0:56, and a close on the live Solana dApp Store listing. Brief:
`marketing/ELYRA-INVESTOR-FILM-CLAUDE.md`. Delivery: `output/elyra-investor-film/`.

Everything on screen is a real capture of the product: the live website on
the demo account (Playwright, 2x stills and 1x screencasts) and the Seeker's
own screen (scrcpy and adb). Nothing in a capture is repainted; the only
change ever made to one is a privacy blur (the header's wallet chip, an agent
key's fingerprint). Trading is on Paper or an unsubmitted draft; the fund and
the mandate are drafts; the swap is a quote under review, never signed; the
read-only agent key was revoked after filming.

## Timeline (150 BPM, 4/4, 60 fps: a beat is 24 frames, a bar 96; 45 bars)

| Frames | Chapter | Ground | Hero |
|---|---|---|---|
| 0–288 | Cold open: source chip, rule change, Desk vote, fund limit; the title | forest | |
| 288–768 | Workspace and Ask Elyra | forest | 1 · the reply's "Pyth" chip match-cut to the chart's own source line (576–648) |
| 768–1344 | Research and markets | ivory | 2 · Scout's quote lined up with the source, cut on the evidence (1056–1152) |
| 1344–1728 | Capital and wallets | forest | 3 · the ledger's pieces line up, then the whole page, on the allocation (1632–1728) |
| 1728–2304 | Strategy and trading | deep forest | 4 · rule → backtest → TP/SL, joined by a trace on the ground (2112–2184) |
| 2304–2880 | AI funds and agent rails | deep forest | 5 · Mandate, Limit, Review on three beats; the signing line (2688–2880) |
| 2880–3360 | Forecasts, Arena and reach; the full-screen impact; the panel's edge | forest | |
| 3360–4032 | The Seeker: native montage, then the dApp Store listing | ivory | |
| 4032–4320 | The close (4.8 s) | forest | |

`src/cues.json` holds every sync point; the picture (`src/scenes/`) and the
score (`audio/score.mjs`) both read it.

## Layout

- `src/Film.tsx`, `src/Root.tsx`: the 1920 × 1080, 4,320-frame composition and the review poster.
- `src/scenes/`: one file per chapter, each mounted at the top level, so every frame number in it is a film frame.
- `src/components/Layout.tsx`: the three recurring compositions (full frame, panel, aligned split), labels on the ground, the lime accent, the chapter tag.
- `src/shots.ts`: every capture and the CSS regions it is cropped to.
- `capture/`: the Playwright tour (`tour.mjs`, one section per surface), the Telegram Mini App capture, the phone recorder (`rec.sh`).
- `audio/score.mjs`: the original synthesised score (no samples, no third-party music), mixed with the supplied voice line 07 and mastered to −14 LUFS integrated, true peak −4 dBTP before encoding.
- `scripts/`: `prepare-captures.sh` (conform takes), `ask-clip.mjs` (the Ask burst timed to the film), `stills.mjs` (review stills and poster), `render.sh` (picture and AAC mux), `qc.sh` (media checks), `evidence.mjs` (the feature evidence sheet), `captions.mjs`.

## Rebuild

```bash
pnpm install                    # or reuse node_modules from another film in marketing/
# captures (signed-in Playwright profile in a scratch folder, never in the repo)
PROFILE=<profile> OUT=<takes> FRAMES=<scratch> node capture/tour.mjs <section>[,<section>…]
TAKES=<takes> PHONE=<phone takes> bash scripts/prepare-captures.sh
node audio/score.mjs            # public/audio/investor-mix-live.wav and out/stems
node scripts/stills.mjs         # review stills and contact sheets
node scripts/stills.mjs poster  # the review poster (out/stills/poster.png)
bash scripts/render.sh 0.5      # full-speed draft
bash scripts/render.sh          # the master
bash scripts/qc.sh ../../output/elyra-investor-film/elyra-investor-film-16x9-1920x1080-60fps.mp4
node scripts/evidence.mjs && node scripts/captions.mjs
```

Set `REMOTION_BROWSER` to Playwright's headless shell when Remotion's own
browser does not start (`~/Library/Caches/ms-playwright/chromium_headless_shell-*/…`).

## Waiting compressed, never invented

The Ask reply took 29 s (the team's work 23 s); the film shows it in 1.4 s
(`scripts/ask-clip.mjs`). The Scout read took 70 s; the film jumps from the
click to the moment its claims appear. The report and the backtest are shown
as they rendered. Compression of waiting is editorial, not a speed claim.
