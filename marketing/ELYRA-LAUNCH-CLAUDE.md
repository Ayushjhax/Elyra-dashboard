# Elyra launch film for Claude Code

## Setup before you paste

Open Claude Code in `/Users/ayush/Desktop/Elyra-dashboard`. Claude can make the film with local tools. Connect **Microsoft Playwright MCP** if you want it to drive the website, take PNGs and record browser sessions interactively. Playwright scripts are also a good option for repeatable, high-resolution takes. [Claude Code MCP setup](https://code.claude.com/docs/en/mcp) · [Playwright MCP](https://github.com/microsoft/playwright-mcp) · [Playwright screencast API](https://playwright.dev/docs/api/class-screencast)

```bash
claude mcp add --transport stdio --scope local playwright -- npx -y @playwright/mcp@latest --caps=devtools
claude mcp list
```

- **Editing and rendering.** Use the repository’s Remotion components. Install the official Remotion skill from an existing Remotion project with `npx remotion skills add` if Claude needs it. FFmpeg and ffprobe are already on this Mac. [Remotion Agent Skills](https://www.remotion.dev/docs/agents/skills) · [Remotion license FAQ](https://www.remotion.dev/docs/license/faq) · [FFmpeg](https://ffmpeg.org/documentation.html)
- **Phone capture.** Plug in the Solana Seeker, unlock it, approve USB debugging and open Elyra. Use a clean demo account on both devices. ADB is already installed. The open-source scrcpy records the native screen over USB. Install it with `brew install scrcpy` if needed. Record an extra physical shot of your hand picking up the phone if you have a second camera. [scrcpy recording controls](https://github.com/Genymobile/scrcpy/blob/master/doc/recording.md)
- **Sound.** The seven supplied MP3 voiceover clips are in `output/elyra-launch-film/voiceover/`. Use them with an original or commercially cleared instrumental. FFmpeg can conform the clips to the mix sample rate during editing.

In Claude Code, paste the brief below or say **“Execute the Claude production prompt in `marketing/ELYRA-LAUNCH-CLAUDE.md` and render the finished film.”**

## Claude production prompt

You are the creative director, motion designer, editor and sound designer for **Elyra**, an agentic crypto trading terminal on the web and Solana Mobile. Make a **55-second launch film called “What would change your mind?”** Follow one real SOL question from the desktop workspace to a price alert on the Seeker. Show someone checking an answer against its sources, testing an idea on paper and taking the market with them when they leave the desk. The launch should have the clarity of a ChatGPT product demo and the timing of a music video.

Deliver the local renders and editable project. Start with `README.md`, `CLAUDE.md`, `docs/ELYRA_BRAND.md`, `marketing/elyra-launch/README.md`, `marketing/elyra-update/README.md` and `output/launch-video-45s/ASSET-MANIFEST.md`. The last two videos are useful for existing assets and pacing context. Build the new composition around the desktop-to-phone handoff. Use a separate project under `marketing/elyra-launch-film/` and put the deliverables under `output/elyra-launch-film/`.

### Picture script and sound cues

The master is 55 seconds at 60 fps, 3,300 frames. Use a 144 BPM, 4/4 grid with 25 frames per beat and 100 per bar. Frame ranges are start-inclusive and end-exclusive. The exact sync comes from the edited track transients.

| Time and frames | Picture and copy | Music and sound |
|---|---|---|
| **0:00–0:03.33** · 0–200 | Start inside the real desktop SOL chart. Move the crosshair once and cut to the waiting Ask Elyra cursor. Put **What would change your mind?** on screen from the opening beat. Let the second shot settle before the answer sequence. | One close, dry click. Low pulse. A short inhale in the score before the first kick. |
| **0:03.33–0:11.67** · 200–700 | Pull back into the desktop chart and Ask Elyra side by side. Send **“What changed for SOL today? Give me three bullets with sources and one chart level worth watching, if the data supports it.”** Show an actual streamed reply. Cut waiting time out and keep the send, first words and final cited insight. Enlarge one readable line and its real source chip. Hold them for at least two seconds. Pick a SOL level supported by the reply or visibly marked on the chart. Carry that same level into the mobile alert. | Kick lands on the desktop reveal. Use a key press, a send tick and one pitched tone when the source comes into focus. Pull the hats back for the read. |
| **0:11.67–0:20** · 700–1200 | Guide the eye from SOL’s chart to a genuine strategy backtest result, then to the chart’s order ticket with **Paper** visibly selected. Use **Test it on paper.** Keep the backtest label and Paper state readable. End on the ready ticket with size and risk controls visible. | Bass gains definition. A short tonal rise punctuates the backtest result. Give the Paper switch a single mechanical click. |
| **0:20–0:28.33** · 1200–1700 | Widen the world in three composed shots. Start on **Portfolio / Capital Intelligence** with a readable exposure or risk detail. Cut to **Scout** showing a checked source or smart-money view. Finish on **Research / The Desk** with a real report or forecast memo. Use the in-product labels. Let the selected line or column carry the eye from shot to shot. | Percussion builds across the three cuts. Use one accent for a real interaction in each shot. Give this section the strongest groove. |
| **0:28.33–0:36.67** · 1700–2200 | **Hero move.** Frame the desktop SOL candle so the chart grid and SOL label land in the same place as the matching native capture. Cut the desktop rectangle into the Seeker silhouette, then pull back to reveal the handset. If a physical take is available, try a quick insert of the grip or side button on the reveal. Hold the native SOL screen, then open the same Ask conversation if it appears on both devices. Otherwise stay with the same SOL market and open its native analysis. | Drop the low end for half a beat before the match cut. Bring it back on the phone reveal with one tactile thump. Leave space for the handset to register. |
| **0:36.67–0:45** · 2200–2700 | On the Seeker, set up a real SOL price-alert draft with the threshold visible. Give this gesture the longest hold in the section. Follow it with one or two quick real inserts from mobile Research, Portfolio, or a wallet review screen. Use **Set a price alert.** Show an actual saved alert or push only if captured on the demo account and authorized. | A clean tap lands on the alert control. Bring back the high percussion for the inserts. The rhythm peaks before the final pullback. |
| **0:45–0:50** · 2700–3000 | Bring the terminal and handset into one wide composition. Use **Make your own call.** Keep SOL recognizable on both. Let the motion resolve and hold the composition before the last downbeat. | Strip back to bass and one sustained note. Cut the mix to near silence from frame **2985** through **2999**. |
| **0:50–0:55** · 3000–3300 | Reveal the emblem, **Elyra**, and **Live on Solana dApp Store** together. Use the official `mobile/assets/dapp.png` badge at its original proportions, the real handset screen and a small `getelyra.xyz`. Hold the card for the full five seconds. Confirm the public listing on the Seeker or in the publisher portal before using the live wording. For a pre-release export, use **Coming to Solana Mobile** and save the live card for release. | Biggest downbeat at frame **3000**. Two-note Elyra motif with a warm resolution. Let the tail finish over the card. |

### Voiceover script

Use the supplied voiceover as the primary narration. The filenames below match the files in `output/elyra-launch-film/voiceover/`. Listen for the full line and check pronunciation before placing each clip. Keep the original MP3s as inputs and make any edits or conversions on copies. Leave the desktop-to-phone handoff to the music. Match the last clip to the verified end card. When the pre-release card is needed, let that card play over the score unless a matching alternate read is supplied.

| Source MP3 | VO window | Expected read |
|---|---|---|
| `01-hook.mp3` | 0:00.55–0:02.80 | “What would change your mind?” |
| `02-sources.mp3` | 0:04.00–0:08.40 | “Ask what moved SOL. Then check the sources.” |
| `03-paper.mp3` | 0:12.20–0:15.60 | “Test an idea on paper.” |
| `04-exposure..mp3` | 0:20.40–0:23.80 | “See where you’re exposed.” |
| `05-alert.wav.mp3` | 0:38.00–0:41.30 | “Set an alert at the price you care about.” |
| `06-your-call.mp3` | 0:45.70–0:47.80 | “Make your own call.” |
| `07-launch.mp3` | 0:50.55–0:54.20 | “Elyra. Live on the Solana dApp Store.” |

**Music generation brief**

> Compose an original, 55-second instrumental electronic cue at 144 BPM in 4/4. Start with a single tactile transient and a tight sub pulse. Build with broken-beat drums, dry metallic foley and a restrained syncopated synth. Give the browser reveal a low kick, let the cited answer breathe, then push the groove through the desktop sequence. Leave a pocket for a desktop-to-phone match cut near 0:28.33. The last five seconds get one decisive impact, a two-note melodic signature and a warm chord that decays cleanly. Keep the rhythm and lead motif audible on a phone speaker. Deliver an instrumental with space for short spoken phrases. Supply drums, bass, synth and effects as separate stems if possible.

Use original, supplied or commercially cleared music and record its source. If using a generator, measure the delivered tempo and conform the track to the cue map. Keep UI foley on a separate stem. Duck the music under VO. Master the final mix near **−14 LUFS integrated** and check the encoded AAC peaks stay at or below **−1 dBTP**. Export a 48 kHz WAV mix and the available stems.

### Screenshots and recordings to take first

Audit the existing raw captures and `footage-60fps/` under `output/launch-video-45s/`. Recapture missing or out-of-date material. For each hero shot take a lossless PNG of the readable end state and an 8–15 second recording with a second of steady picture on each side of the interaction. Keep rolling through the completed answer or backtest if it takes longer. Get a wide take plus a detail take for the chart, answer and alert. Use native portrait capture on the Seeker and high-resolution browser capture for the web. Start with a 1920×1080 viewport and take 2× screenshots for detail crops. Use a 60 fps capture target where supported. Record the desktop and phone SOL clips in the same session, using the same timeframe and comparable zoom so the cut matches.

| Source | Capture |
|---|---|
| **Web · must have** | The terminal’s SOL chart, crosshair and watchlist. Ask Elyra beside the chart from typed question through actual streaming reply and source. A strategy backtest result and Paper order ticket. Portfolio risk or holdings and Capital Intelligence context. One Scout evidence view and one actual research report or Desk memo. |
| **Seeker · must have** | SOL in Markets and the matching chart. Ask Elyra’s mobile reply and source. A price-alert draft and actual inbox state. One mobile Research result, Portfolio view or wallet review. The app’s store listing if available. |
| **Web · supporting features** | Saved layouts, chart trading, voice and attachments, Daily Briefing, Research and backtest comparisons, signals and Insider Watch, arbitrage/sentiment/yield/unlocks, Polymarket scan and paper baskets, tokenized stocks, Intelligent Portfolios and world markets, automation and copy trading in Paper, Arena leagues, AI funds, agent rails, and English/中文. Grab an extra shot of Telegram, Events or referrals if it adds a clear beat. Use related tabs, UI labels and a few inserts to show the depth without trading away the readable hero shots. |
| **Seeker · supporting features** | Watchlist, decision brief, smart money, Portfolio risk/DeFi, Research reports and prediction markets, native wallet/Connections, receive/swap review and referrals. Capture the controls in their actual shipped flow. |
| **Physical · optional** | Film your own Seeker. On a dark desk, shoot one clean pickup and one tight shot of the light running along the side rail. Lock exposure and focus. Shoot a few seconds before and after each movement for edit handles. |

Have me unlock the phone, approve USB debugging or sign into the demo account if required. Keep building with existing genuine footage while waiting for any device-only take. Keep Paper and Backtest labels in frame. Use draft or review states for financial actions, and remove emails, wallet addresses, balance details and notification previews from public frames where they identify the account. Use only real UI, real results and genuine citations. Opening the same conversation on both devices is a shot to verify, not something to recreate in post.

### Art direction and delivery

Use the repo’s Fustat, dark forest `#101710`, ivory `#F7F8EA`, and Elyra lime `#E4EB9D`. Let a single chart line or active control guide the eye through real UI. Build with match cuts, restrained push-ins and occasional type over dark negative space. Hold the complete product after a reveal. Let the rhythm accelerate between readable moments. The film should read on mute and at phone size. Use the real mark in `mobile/assets/images/elyra-emblem.png`.

For reference, study how a complete interaction is shown in the GPT‑4o demos and how the ChatGPT Atlas launch keeps the product visible during the explanation. Use those for demo structure. Pull reflection and texture references from a Pinterest moodboard if helpful. If the physical pickup is unavailable, a fraction of a second of a cleared abstract texture can work behind the handoff. Keep the handset and interface from our own assets. [GPT-4o product demos](https://openai.com/index/hello-gpt-4o/) · [ChatGPT Atlas launch](https://openai.com/index/introducing-chatgpt-atlas/) · [Optional dark-ripple footage](https://www.pexels.com/video/abstract-dark-rippled-surface-in-motion-36117660/) · [Pexels license](https://www.pexels.com/license/)

Render the 1920×1080 60 fps H.264 master with stereo AAC and a 1080×1920 social edit composed for vertical. Keep the question, source proof, handset reveal and end card in the vertical cut. Export the caption file for any VO version, a launch thumbnail, mix and stems, a shot log with source paths and rights, and the editable Remotion project. Review a draft at phone size and with sound off. Use ffprobe to verify the master’s resolution, audio and 3,300 frames. Check the source hold, Paper label, match cut and platform card in the final encode. Deliver local files and report any shots substituted from the existing footage.
