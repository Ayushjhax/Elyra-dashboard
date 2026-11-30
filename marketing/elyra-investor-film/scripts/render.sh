#!/usr/bin/env bash
# Renders the silent masters, then muxes the 24-bit 48 kHz mix as AAC (the
# audio never passes through Remotion's resampler), trimmed to 3,300 frames.
#
#   bash scripts/render.sh [prerelease|live] [wide|tall|both] [scale]
#   bash scripts/render.sh prerelease both          # the two deliverables
#   bash scripts/render.sh prerelease wide 0.5      # a 960 × 540 animatic
#
# "live" uses the "Live on Solana dApp Store" card and voice line 07; only
# render it once the public listing is confirmed.
set -euo pipefail
cd "$(dirname "$0")/.."
CARD=${1:-prerelease}
CUTS=${2:-both}
SCALE=${3:-1}
OUT=../../output/elyra-launch-film
mkdir -p "$OUT/drafts" out/drafts
BROWSER=${REMOTION_BROWSER:-$(ls -d ~/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-mac-arm64/chrome-headless-shell 2>/dev/null | tail -1)}

render() {
  local id=$1 layout=$2 name=$3
  npx remotion render "$id" "out/$name-video.mp4" --muted --scale="$SCALE" \
    --props="{\"layout\":\"$layout\",\"card\":\"$CARD\",\"withAudio\":false}" \
    ${BROWSER:+--browser-executable="$BROWSER"} --timeout=120000 --log=error
  ffmpeg -loglevel error -y -i "out/$name-video.mp4" -i "public/audio/launch-mix-$CARD.wav" \
    -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 256k -ar 48000 -ac 2 \
    -t 55 -movflags +faststart "$OUT/$name.mp4"
  echo "wrote $OUT/$name.mp4"
}

if [ "$CUTS" = "wide" ] || [ "$CUTS" = "both" ]; then
  if [ "$SCALE" = "1" ]; then render LaunchFilm wide "elyra-launch-film-16x9-1920x1080-60fps-$CARD"; else render LaunchFilm wide "drafts/animatic-wide-$CARD-x$SCALE"; fi
fi
if [ "$CUTS" = "tall" ] || [ "$CUTS" = "both" ]; then
  if [ "$SCALE" = "1" ]; then render LaunchFilmVertical tall "elyra-launch-film-9x16-1080x1920-60fps-$CARD"; else render LaunchFilmVertical tall "drafts/animatic-tall-$CARD-x$SCALE"; fi
fi
