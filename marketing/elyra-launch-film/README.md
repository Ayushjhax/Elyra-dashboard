# Elyra launch film: "What would change your mind?" (Remotion project)

A 55-second launch film that follows one real SOL question from the desktop
terminal to a price alert on the Solana Seeker. The brief is
`marketing/ELYRA-LAUNCH-CLAUDE.md`. Deliverables go to
`output/elyra-launch-film/`.

- Master: 1920 × 1080, 60 fps, exactly 3,300 frames, H.264 + stereo AAC 48 kHz.
- Social edit: 1080 × 1920, the same 3,300 frames, composed for vertical
  (not a crop of the master).
- Mix: −14 LUFS integrated, under −1 dBTP on the encoded AAC (measured
  −14.2 LUFS, −2.4 dBTP), 48 kHz / 24-bit WAV.

It stands alone, like the other films in `marketing/`. The only file it reads
from the app is `lib/tokens.ts`, so the film uses the product's real colours.

## Status (1 December 2026): delivered

Both cuts are rendered and pass QC: 3,300 frames each at 60 fps, −14.2 LUFS,
−2.7 dBTP on the AAC, no slates.

- **Deliverables:** in `output/elyra-launch-film/`, listed in `DELIVERY.md` there.
- **Shots:** `SHOT-LOG.md` there gives every shot's source, capture time and treatment.
- **Captures:** all from 30 November 2026, 19:35–19:53 UTC.
  - Web: the live site, https://try.getelyra.xyz, signed in to the demo account (the owner signed in once; the session lived in a scratch browser profile).
  - Phone: the Seeker over scrcpy.
- **End card:** uses the live wording because the listing was confirmed in the Seeker's own dApp Store app.

Notes for a re-shoot:

- **Ask takes:** don't record a screencast and clipped screenshots at the same time. The clips leak into the screencast; that run's 1x screencast is unusable. The film uses the 2x panel burst over a 2x still of the same layout.
- **Phone account:** the phone Portfolio shows $0.00 while the web account shows $15.46. The phone appears to be on a different account or wallet.
- **Unused takes:** the phone Portfolio take and the phone's (empty) Ask view are not used.
- **scrcpy 5.0.1:** it sometimes dies on its first start (`capture/phone.sh` retries). It writes frames only when the screen changes, so a take that ends on a still screen looks shorter. `scripts/prepare-captures.sh` holds the last frame.

## Commands

```bash
cd marketing/elyra-launch-film
npm install
npm run audio        # score, foley and voice → public/audio/launch-mix-{prerelease,live}.wav, out/stems (≈8 s)
npm run studio       # preview and scrub
node scripts/stills.mjs                    # review stills of both cuts + contact sheets → out/stills
bash scripts/render.sh live both            # the two masters → output/elyra-launch-film/
bash scripts/render.sh live wide 0.5        # a 960 × 540 draft → output/elyra-launch-film/drafts/
TAKES=… PHONE=… bash scripts/prepare-captures.sh   # conform raw takes into public/captures (+ originals to output/)
npx remotion still Thumbnail …              # the thumbnails (Thumbnail, ThumbnailVertical)
node scripts/captions.mjs                   # SRT and VTT from the voice placements
bash scripts/qc.sh <file.mp4> wide|tall     # specs, 3,300 frames, loudness/true peak on the AAC, no slates left
npm run typecheck
```

`render.sh live …` renders the "Live on Solana dApp Store" card with voice
line 07: the listing was confirmed on the Seeker on 1 December 2026.
`render.sh prerelease …` renders "Coming to Solana Mobile", without the badge
(it says "Get it on Solana dApp Store") and without line 07.

Rendering uses Playwright's headless shell
(`~/Library/Caches/ms-playwright/chromium_headless_shell-*`) unless
`REMOTION_BROWSER` names another: Remotion's own copy does not start when
`node_modules` is cloned from another film.

## Where things live

| Path | What it holds |
|---|---|
| `src/cues.json` | Every sync point in film frames, and where each voice clip sits. The picture and the score both read it, so a cut and its sound cannot drift apart. |
| `src/shots.ts` | Every capture the film uses, the CSS-pixel geometry the cameras frame, the match-cut points, and each take's own moments (send, first words, click, result). |
| `src/Film.tsx` | The scene list. `layout` picks the cut, `card` the end card. |
| `src/scenes/*.tsx` | Hook (0–200), Ask (200–700), Paper (700–1200), Widen (1200–1650), Hero (1650–2200), Alert (2200–2700), Together (2700–3000), End (3000–3300). Each is written in film frames, with a camera per layout. |
| `src/components/` | `Shot` (a window onto a capture: moved and uniformly scaled, never stretched or repainted), `Mark` (a lime bracket on an element, in the capture's own coordinates), `Device` (the Seeker-style handset from `marketing/elyra-launch`), `PhoneScreen`, `Title`/`Label`, `Backdrop`, `Slate`. |
| `src/lib/cam.ts` | Web cameras in CSS pixels, so one key frames a 1x screencast and a 2x still identically. |
| `audio/score.mjs`, `audio/dsp.mjs` | The original score and sound design, synthesised in code (no samples), plus the voice chain, the ducking and the master. |
| `capture/` | Playwright scripts for every web take (`chart`, `ask`, `paper`, `widen`, `measure`) and their shared helpers (`lib.mjs`). |
| `public/` | Fonts, the brand files (byte-identical to `mobile/assets/dapp.png` and `mobile/assets/images/elyra-emblem.png`), captures and the mixes. |

## The cut (60 fps, 144 BPM, one bar = 100 frames)

| Frames | Picture | Sound |
|---|---|---|
| 0–200 | Inside the live SOL chart: one click engages it, the crosshair moves once; then Ask Elyra's composer, waiting. **What would change your mind?** from the first frame. | A dry click (8), a low pulse, the drone; voice 01 at 33; the score breathes in (166–198). |
| 200–700 | The chart and Ask Elyra side by side; the question typed and sent; the team at work and the answer streaming, waiting cut out; one line and its sources enlarged and held 2.5 s; the SOL level it names. | The first kick on 200; key presses, the send tick (275); voice 02 split at its pause (240, 405) so "Then check the sources" lands with the source; one pitched tone as the source comes into focus (475). |
| 700–1200 | A real backtest beside the chart, its result card readable; the header switch to Paper; the chart's ticket on the paper account, ready, size and TP/SL in view. **Test it on paper.** | The bass gains definition; a tonal rise into the result (775); one mechanical click on Paper (900); voice 03 at 800. |
| 1200–1650 | Portfolio, Scout · Smart money, the Desk: one column beside the chart, three contents. | The strongest groove, building cut by cut, one accent per shot; voice 04 at 1230. |
| 1650–2200 | The desktop chart framed to the phone's; the frame closes into the Seeker's silhouette; match cut to the phone's SOL chart; pull back to the handset; the native screen held; SOL's analysis on the phone. | The low end drops for the last half beat (1687); a sweep through the cut; one tactile thump as the handset lands (1750). No voice: the music carries the handoff. |
| 2200–2700 | On the Seeker: the SOL price-alert draft at the film's level (71.1333), the longest hold; then a Research insert (a saved report), pushed into. **Set a price alert.** | A clean tap (2250), the digits, voice 05 at 2290; the high percussion back for the inserts; a roll into 2700. |
| 2700–3000 | Terminal and handset in one composition, held. **Make your own call.** | Bass and one sustained A; voice 06 at 2750; near silence 2985–2999. |
| 3000–3300 | Emblem, wordmark, the line, the handset's real screen, getelyra.xyz (and the badge on the live card), held five seconds. | The biggest downbeat; the Elyra signature (D5, then A5 a beat later) and a warm D major; voice 07 on the live card only. |

## Voice

The seven supplied MP3s in `output/elyra-launch-film/voiceover/` are inputs
and are never modified; `audio/score.mjs` decodes slices of them. Each read
was transcribed with whisper.cpp (small.en) before placement and matches the
brief word for word. Two pronunciations for the owner to confirm by ear:
"Elyra" transcribes as "Elira" and "dApp" as "DAP".

The chain: high-pass at 85 Hz, a small dip at 240 Hz and a presence lift at
3.2 kHz, a gentle compressor, each clip matched to −16 LUFS. The music ducks
under every line, stem by stem (pads −15 dB, effects −14, drums −13, bass −8,
UI −6), eased in 80 ms ahead of each word. Voice sits 7.8–24 dB above the bed
(K-weighted) in every window.

## Capture runbook

Web (`capture/`, Playwright 1.65, the live site on the demo account):

```bash
SP=<scratch>; PROFILE=$SP/pw/profile OUT=$SP/takes FRAMES=$SP/frames   # SITE defaults to https://try.getelyra.xyz
node capture/chart.mjs                       # opening: workspace still, 2x crosshair sequence, composer waiting
node capture/match.mjs                       # desktop half of the match cut (run beside capture/phone.sh sol)
node capture/ask.mjs                         # the question, the streamed answer, its geometry and text
node capture/paper.mjs both                  # backtest beside the chart; Live → Paper; the ready ticket
node capture/widen.mjs portfolio,capital,scout,desk
```

Screencasts are capped by Chromium at CSS-pixel size (1920 × 1080), so they
serve the wide shots; push-ins come from 2x stills and from frame-by-frame 2x
sequences (one screenshot per film frame) for anything that can be stepped:
the pointer and typing. Each script writes the geometry and moments the edit
needs beside its takes; copy them into `src/shots.ts`.

Phone (scrcpy 5.0.1 over USB, native portrait): record each take with
`scrcpy --no-audio --no-window --max-fps=60 -b 24M --record=<file>.mp4`, take
stills with `adb exec-out screencap -p`, then conform to the 1200 × 2520 app
area with
`ffmpeg -i in.mp4 -map 0:v:0 -vf "fps=60,crop=1200:2520:0:96,setsar=1" -c:v libx264 -crf 14 -pix_fmt yuv420p -an out.mp4`.
Shoot the phone's SOL chart in the same minute and interval (1H) as the
desktop chart, so the match cut lands on the same candles and price.

## Rights

Every frame of product UI is Elyra, captured from the live site or the
Seeker; nothing is rebuilt, generated or repainted. The score and sound design
are original, synthesised in code. The voice is the owner's supplied
recording. Fonts: Fustat (OFL 1.1, the website's), General Sans and DM Serif
Display (the Android app's own files). The badge and emblem are Elyra's brand
files, drawn unmodified.
