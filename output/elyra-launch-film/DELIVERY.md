# Elyra launch film: "What would change your mind?" — delivery

One real SOL question, from the desktop terminal to a price alert on the
Solana Seeker. 55 seconds, 3,300 frames at 60 fps, cut to a 144 BPM score.
Rendered 1 December 2026 from `marketing/elyra-launch-film` (the editable
Remotion project).

## Files

| File | What it is |
|---|---|
| `elyra-launch-film-16x9-1920x1080-60fps-live.mp4` | **Master.** 1920 × 1080, 60 fps, exactly 3,300 frames, H.264 High 4:2:0 (~16 Mb/s), stereo AAC-LC 48 kHz 256 kb/s, 55.000 s |
| `elyra-launch-film-9x16-1080x1920-60fps-live.mp4` | **Social edit.** 1080 × 1920, the same 3,300 frames, every shot recomposed for vertical (question, source proof, handset reveal and end card kept) |
| `elyra-launch-film-thumbnail-16x9-1920x1080.png`, `…-9x16-1080x1920.png` | Launch thumbnails: the question, the terminal with the cited answer, the handset with the alert at the same level |
| `captions/elyra-launch-film-live.srt` / `.vtt` | Captions for the voiced cut (all seven lines). `…-prerelease.*` leave out line 07 |
| `audio/elyra-launch-film-mix-live-48k-24bit.wav` | The final mix, 48 kHz / 24-bit stereo, exactly 55.000 s. `…-prerelease…` is the same mix without line 07 |
| `audio/stems/` | Drums, bass, synth, FX, UI foley and voice, ducked as in the mix at the master's gain (pre-glue, pre-limiter), plus a mastered music-only and a music-and-effects (no voice) version, and `vo-placement.json` |
| `captures/web/`, `captures/phone/` | Lossless originals of every take: 2x PNG stills, 2x sequences, screencasts with their `.marks.json`, the raw Seeker recordings, and the dApp Store listing on the Seeker (`phone/evidence-dapp-store-listing.png`) |
| `SHOT-LOG.md` | Every shot: frames, source file, capture time, treatment, rights; what was not used and why; the account's state |
| `contact-sheet-16x9.jpg`, `contact-sheet-9x16.jpg` | Every 69th frame of each encode |
| `voiceover/` | The seven supplied MP3s, untouched (the edit reads slices of them) |

The editable project is `marketing/elyra-launch-film/`. Its README covers:

- the commands;
- the cue file the picture and the score share (`src/cues.json`);
- the shot data (`src/shots.ts`);
- the capture scripts (`capture/`).

## QC (measured on the encodes)

| | 16:9 master | 9:16 edit |
|---|---|---|
| Picture | 1920 × 1080, 60/1, **3,300 frames** | 1080 × 1920, 60/1, **3,300 frames** |
| Audio | AAC 48 kHz stereo | AAC 48 kHz stereo |
| Loudness | **−14.2 LUFS** integrated | −14.2 LUFS |
| True peak | **−2.7 dBTP** (limit −1) | −2.7 dBTP |
| Takes still slates | 0 | 0 |

- **Voice over music:** voice sits 7.8–24 dB above the ducked bed (K-weighted) in every line. A speech-to-text pass on the master's own AAC recovers all seven lines word for word.
- **Voice windows:** every line sits inside its brief window: 0.68 s, 4.07 s (with "Then check the sources." at 6.88 s), 13.41, 20.57, 38.31, 45.90 and 50.63 s.
- **Sync points:**
  - 200: first kick, desktop reveal.
  - 275: send.
  - 475: pitched tone as the source comes into focus.
  - 775: backtest result.
  - 900: Paper click.
  - 1687: low end drops for half a beat.
  - 1700: match cut.
  - 1750: handset thump.
  - 2250: alert tap.
  - 2985–2999: near silence.
  - 3000: the biggest downbeat and the end card, which holds for 5.00 s.
- **Phone size and sound off:** checked at 360 px wide (vertical) and 640 px (16:9). The question, the marked level line and its sources line, the Paper ticket, "71.1333" on the alert and the end card read on mute. The captions carry the two lines with no on-screen title ("Ask what moved SOL. Then check the sources." and "See where you're exposed.").
- **The checks the brief names**, frame by frame:
  - Source hold: 450–600.
  - Paper label: the switch on 900–930, then "Paper account $99,997.50" on the ticket from 962.
  - Match cut: 1699/1700. The pivot rows sit on the same line and "P $71.1333" lands on the same spot at the same size, in both cuts.
  - Platform card: 3000–3300.

## The live card

**"Live on Solana dApp Store"**, the official badge and voice line 07 are used.

- **The check:** the listing was confirmed on the Seeker. The Solana dApp Store app's own search lists "Elyra: Crypto Companion — Your Solana portfolio, markets and AI assistant" with Elyra's icon. Its "Open" button means the store matches the listing to the installed package.
- **Why the install alone wasn't enough:** Elyra 1.0.1 on this Seeker was installed over adb, so the install itself is not evidence.
- **Pre-release version:** `bash scripts/render.sh prerelease both` renders it ("Coming to Solana Mobile", no badge, no line 07).

## The SOL level

The desktop answer named "the 4H SMA20/50 cluster near $71.1–71.2" as the
chart level worth watching. Inside that cluster sits the prior-day pivot,
**$71.1333**. It is shown in three places:

- the desktop's decision brief ("Pivot at $71.1333");
- the pivot row on both devices;
- the phone's price-alert draft ("Rises above · 71.1333").

## Substitutions and deviations

1. **Ask stream from the panel burst, not the 1x screencast.** The 2x screenshots of the panel, taken during the run, leaked into the screencast, so it can't be used. The burst of the same run is laid over the 2x still of the same workspace.
2. **No same-conversation shot on the phone.** The web conversation does not appear in the app's Ask, so the phone shows SOL's own analysis (its decision brief), as the brief allows.
3. **Phone Portfolio take left out.** It shows $0.00 against the desktop's $15.46. The phone looks to be on a different (empty) account or wallet; worth checking before more filming.
4. **Desktop match chart shot signed out.** It was taken in a separate browser in the same minute as the phone. The chart and pivots are public, and no header is in frame.
5. **The genuine backtest is unflattering.** The library's first strategy on SOLUSDT, daily, over the last 365 days returned −15.3% against −46.7% for buy-and-hold, on one trade. The app shows its own "Too few trades to judge" and "Hypothetical" notes. It was not swapped for a better-looking strategy.
6. **Music is original and synthesised in code**, not generated by a service. There are no samples and nothing to license.
7. **No November footage is used.** None of the earlier film's Seeker footage appears; every frame was shot on 30 November 2026, 19:35–19:53 UTC.
8. **Privacy.** The header's account chip (a truncated wallet address) is blurred wherever it is in frame. No email, full address or notification preview appears.

## For the owner to confirm by ear

The transcription hears "Elyra" as "Elira" and "dApp" as "DAP". If either is
not the intended pronunciation, replace that clip and run `npm run audio`
then `bash scripts/render.sh live both`.
