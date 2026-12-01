#!/usr/bin/env bash
# Renders the silent picture, then muxes the 24-bit 48 kHz mix as stereo AAC
# (the audio never passes through Remotion's resampler), trimmed to 72 s.
#
#   bash scripts/render.sh            # the master: 1920 × 1080, 60 fps
#   bash scripts/render.sh 0.5        # a full-speed 960 × 540 draft
set -euo pipefail
cd "$(dirname "$0")/.."
SCALE=${1:-1}
OUT=../../output/elyra-investor-film
mkdir -p "$OUT/drafts" out
BROWSER=${REMOTION_BROWSER:-$(ls -d ~/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-mac-arm64/chrome-headless-shell 2>/dev/null | tail -1)}
if [ "$SCALE" = "1" ]; then NAME="$OUT/elyra-investor-film-16x9-1920x1080-60fps"; else NAME="$OUT/drafts/draft-x$SCALE"; fi
npx remotion render InvestorFilm "out/picture-x$SCALE.mp4" --muted --scale="$SCALE" \
  --props='{"withAudio":false}' ${BROWSER:+--browser-executable="$BROWSER"} --timeout=240000 --log=error
ffmpeg -loglevel error -y -i "out/picture-x$SCALE.mp4" -i public/audio/investor-mix-live.wav \
  -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 320k -ar 48000 -ac 2 \
  -t 72 -movflags +faststart "$NAME.mp4"
echo "wrote $NAME.mp4"
