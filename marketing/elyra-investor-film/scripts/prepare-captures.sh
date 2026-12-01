#!/usr/bin/env bash
# Conforms the raw takes into public/captures for the edit, and copies the
# lossless originals to output/elyra-investor-film/captures.
#
#   TAKES=<web takes dir> PHONE=<phone takes dir> bash scripts/prepare-captures.sh
#
# Web stills: the lossless 2x PNGs are delivered as shot; the edit reads JPEG
# q95 copies (visually lossless, far faster to decode at 3840 × 2160).
# Recordings (1x screencasts) are copied as conformed by capture/lib.mjs.
# The Ask burst (timestamped 2x frames of the Elyra panel) becomes a clip
# timed to the film by scripts/ask-clip.mjs: the 23 s the team worked is
# compressed, the reply streams at about nine times speed, nothing is redrawn.
# Phone: scrcpy records only when the screen changes, so the fps filter
# conforms each take to 60 fps by timestamp and holds its last frame 4 s; the
# app area is 1200 × 2520 (status bar 96 px and gesture strip 54 px cropped;
# Device redraws a clean status bar). Earlier native takes come from the
# launch film (30 Nov) and the 4 Nov capture kit (output/launch-video-45s).
set -euo pipefail
cd "$(dirname "$0")/.."
TAKES=${TAKES:?web takes dir}
PHONE=${PHONE:?phone takes dir}
LAUNCH=../../output/elyra-launch-film/captures
KIT=../../output/launch-video-45s
WEB_OUT=public/captures/web
PHONE_OUT=public/captures/phone
DELIVER=../../output/elyra-investor-film/captures
mkdir -p "$WEB_OUT" "$PHONE_OUT" "$DELIVER/web" "$DELIVER/phone"

jpeg() { ffmpeg -loglevel error -y -i "$1" -q:v 2 -qmin 1 "$2"; }

# web stills shot for this film (1 Dec), and the launch film's (30 Nov)
for f in "$TAKES"/i-*.png; do
  n=$(basename "$f" .png)
  jpeg "$f" "$WEB_OUT/$n.jpg"
  cp "$f" "$DELIVER/web/"
done
for s in w03-backtest-result w04-ticket w04-paper-on w05-portfolio w06-capital w07-scout-smart w08-desk-memo-in-view; do
  jpeg "$LAUNCH/web/$s.png" "$WEB_OUT/$s.jpg"
  cp "$LAUNCH/web/$s.png" "$DELIVER/web/"
done

# recordings
for v in "$TAKES"/i-*-1x.mp4; do
  cp "$v" "$WEB_OUT/"
  cp "$v" "$DELIVER/web/"
  m="${v%.mp4}.marks.json"; [ -f "$m" ] && cp "$m" "$DELIVER/web/"
done
for v in w03-backtest-1x w04-paper-switch-1x w04-ticket-1x w08-desk-convene-1x; do
  cp "$LAUNCH/web/$v.mp4" "$WEB_OUT/"
  cp "$LAUNCH/web/$v.mp4" "$LAUNCH/web/$v.marks.json" "$DELIVER/web/" 2>/dev/null || true
done
cp "$TAKES/geometry.json" "$DELIVER/web/"

# the Ask burst, timed to the film
node scripts/ask-clip.mjs "$TAKES/i-ask-2x.burst.json" "$WEB_OUT/i-ask-film.mp4"
cp "$TAKES/i-ask-2x.burst.json" "$DELIVER/web/"

# phone takes → the 1200 × 2520 app area at 60 fps
conform() {
  ffmpeg -loglevel error -y -i "$1" -map 0:v:0 \
    -vf "fps=60,crop=1200:2520:0:96,setsar=1,tpad=stop_mode=clone:stop_duration=4" \
    -c:v libx264 -preset slow -crf 14 -pix_fmt yuv420p -an -movflags +faststart "$2"
}
for p in n01-markets n02-ask-pass n06-store; do
  conform "$PHONE/takes/$p-raw.mkv" "$PHONE_OUT/$p.mp4"
  cp "$PHONE/takes/$p-raw.mkv" "$DELIVER/phone/"
done
for p in p01-sol-chart p03-alert p05-research; do
  conform "$LAUNCH/phone/$p-raw.mp4" "$PHONE_OUT/$p.mp4"
done
# the 4 Nov kit's editing copies are already 1200 × 2520 at 60 fps
for k in 04-portfolio 20-actions-steps 21-inbox 11-report-open; do
  cp "$KIT/footage-60fps-extra/$k.mp4" "$PHONE_OUT/k$k.mp4" 2>/dev/null || cp "$KIT/footage-60fps/$k.mp4" "$PHONE_OUT/k$k.mp4"
done

# phone stills → the app area
crop_still() { ffmpeg -loglevel error -y -i "$1" -vf "crop=1200:2520:0:96" -q:v 2 -qmin 1 "$2"; }
for s in n01-pulse n01-signals n02-ask-top n02-ask-sources n04-account n04-wallet n05-inbox n06-store; do
  crop_still "$PHONE/$s.png" "$PHONE_OUT/$s.jpg"
  cp "$PHONE/$s.png" "$DELIVER/phone/"
done
for s in pdf1 report-card inbox1 actions2 account1; do
  crop_still "$KIT/captures-extra/$s.png" "$PHONE_OUT/k-$s.jpg"
done
for s in 04-portfolio 04-portfolio-details; do
  crop_still "$KIT/captures/$s.png" "$PHONE_OUT/k-$s.jpg"
done
cp "$LAUNCH/phone/evidence-dapp-store-listing.png" "$DELIVER/phone/"

ls -la "$WEB_OUT" "$PHONE_OUT" | awk '{print $5, $9}'
