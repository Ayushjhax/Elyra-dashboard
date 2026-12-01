# Elyra investor film · delivery (private)

Written for: the founder reviewing the cut before it goes to investors. Keep
this folder private; nothing here has been uploaded or shared.

## Files

| File | What it is |
|---|---|
| `elyra-investor-film-16x9-1920x1080-60fps.mp4` | The master: 1920 × 1080, 60 fps, 4,320 frames (72.000 s), H.264, stereo AAC 48 kHz |
| `elyra-investor-film-poster.png` | Review poster, 1920 × 1080 |
| `audio/investor-mix-live.wav` | The final mix, 24-bit 48 kHz stereo; `audio/stems/` holds drums, bass, synth, effects, UI foley and voice |
| `captions/elyra-investor-film.{srt,vtt}` | Captions for the one narrated line |
| `FEATURE-EVIDENCE.md` / `.csv` | One row per capability: what reads, the capture it comes from, the frames where it reads |
| `captures/web`, `captures/phone` | The lossless source captures the edit was built from |
| `drafts/` | The full-speed 960 × 540 review draft |
| `contact-sheets/` | One still per shot from the master, for review on paper |

The editable Remotion project is `marketing/elyra-investor-film/` (README there).

The source captures carry account identifiers (the web wallet chip, the referral code on the referrals page, the phone's wallet address, a revoked agent key's fingerprint); the film blurs or crops every one of them, but the raw captures should stay inside the team.

## What the cut shows

Seventy-two seconds, web first. A cold open of four products acting (a
source chip, a rule changing, the Desk's vote, a fund's limit) opens into the
whole terminal and the line "Elyra. The AI trading terminal." Then, family by
family: the workspace and Ask Elyra; research and markets; capital and
wallets; strategy and trading; AI funds and agent rails; forecasts, Arena and
reach. Five punctuation hits mark the five heroes. The handset arrives on
frame 3360 (0:56.00) after a half-beat rest, followed by the native montage
and the dApp Store listing, then the 4.8 s close.

## Checks

Run on the final encode (`marketing/elyra-investor-film/scripts/qc.sh`), all passing:

- Picture: 1920 × 1080, 60/1 fps, exactly 4,320 frames, 72.000 s, H.264 (yuv420p, BT.709).
- Audio: AAC, 48 kHz, stereo; −13.9 LUFS integrated, −2.3 dBTP true peak on the encoded AAC (target −14 LUFS, ≤ −1 dBTP).
- First handset frame, 3360 (0:56.00): the Seeker's side rail on the bright ground, where the last web panel's edge stood; frames 3348–3359 are the half-beat rest (the low end cut at 3348).
- End card: arrives on 4032 (1:07.20) and holds, unchanged but for a slow settle, to the last frame, 4319: 4.8 s.
- Sync: the five web punctuation hits (600, 1104, 1680, 2112, and the three-hit fill at 2688/2712/2736) and the handset drop at 3360 land on their picture cuts, measured on the encode; every cut sits on a beat or a half-beat (panels inside a split enter a few frames apart).
- Voice: line 07 is heard at 1:07.58 (transcribed back from the mix) and captioned.
- Reviewed as a full-speed draft with sound, as stills one per shot, and as a muted pass at a 13-inch laptop's size (1470 px wide): every proof, label and the end card read without sound.
- Privacy: the header's wallet chip is blurred in every web shot; the referral code, the phone's address and the agent key's value never appear; Capital Intelligence's address is kept out of frame.

## Coverage that could not be shown populated

Every family in the brief is on screen from a real capture (see `FEATURE-EVIDENCE.md`, 75 rows). These parts could only be shown as the product's actual empty or gated state, and are labelled as what they are:

- **Agent rails, request review and audit.** No mandate was granted (granting writes to the account's permanent ledger), so "Waiting for you" and "Agent activity" are their real empty states. The mandate is a filled-in draft; the read-only agent key created for filming was revoked afterwards.
- **AI funds.** The charter and limits are a draft; the fund was never launched, so there is no fund record or NAV.
- **Arena ladder.** Empty (nobody ranks yet), so it is not shown; calls, the puzzle and leagues are.
- **Unlocks.** The unlock source was unavailable on 1 Dec; the tab's own message is shown, labelled.
- **Telegram Mini App.** Outside Telegram it shows its tab shell and asks to be opened from the bot; that is what is shown.
- **Native app, account data.** The phone's account holds nothing, so Portfolio's risk and DeFi are shown as their screens' navigation (4 Nov capture), and the wallet review as the app's Ask → Review → Sign flow (4 Nov); there is no native swap quote. Native Research and Portfolio come from the 4 Nov capture kit; the SOL chart and the alert from 30 Nov; Markets, Ask, the inbox and the store from 1 Dec.
- **Web DeFi positions.** None on the demo account; the positions filter that holds them is shown.
- **Physical handset shots.** No pickup or side-rail macro was filmed; the handset's body is drawn around the Seeker's real screen captures.
- **Founder voice-over.** None supplied; the cut is score-led with the one supplied line at the close.

The backtests are shown with their real (negative) results and their own "a simulation" wording; balances, the Desk's vote and scores are product outputs in their original context.

## Sources

- Picture: the live website on the demo account (try.getelyra.xyz), 30 Nov
  and 1 Dec 2026; the Seeker's own screen on 4 Nov, 30 Nov and 1 Dec 2026.
- Music: an original score synthesised in code for this film
  (`marketing/elyra-investor-film/audio/score.mjs`), no samples or licensed
  music.
- Voice: the supplied `output/elyra-launch-film/voiceover/07-launch.mp3`,
  "Elyra. Live on the Solana dApp Store.", at 1:07.58. No founder voice-over
  was supplied, so the four optional lines are not used.
- Badge and emblem: `mobile/assets/dapp.png` and
  `mobile/assets/images/elyra-emblem.png`, unaltered.
