#!/usr/bin/env bash
# Conforms the raw takes into public/captures for the edit, and copies the
# lossless originals to output/elyra-launch-film/captures.
#
#   TAKES=<web takes dir> PHONE=<phone takes dir> bash scripts/prepare-captures.sh
#
# Web stills: lossless PNG kept as delivered; the edit reads JPEG q95 copies
# (visually lossless, far faster for the renderer to decode at 3840 × 2160).
# 2x bursts (timestamped JPEG frames): conformed to constant 60 fps by their
# own times. Phone takes: scrcpy records only when the screen changes, so the
# fps filter conforms them to 60 fps by timestamp and the last frame is held
# 4 s; the app area is 1200 × 2520 (status bar 96 px and gesture strip 54 px
# cropped; Device redraws a clean status bar).
set -euo pipefail
cd "$(dirname "$0")/.."
TAKES=${TAKES:?web takes dir}
PHONE=${PHONE:?phone takes dir}
WEB_OUT=public/captures/web
PHONE_OUT=public/captures/phone
DELIVER=../../output/elyra-launch-film/captures
mkdir -p "$WEB_OUT" "$PHONE_OUT" "$DELIVER/web" "$DELIVER/phone"

for s in w01-workspace w01-crosshair-end w02-workspace w02-typed w02-answer w03-strategy-ready w03-backtest-result \
         w04-paper-on w04-ticket w05-portfolio w05-portfolio-scrolled w06-capital w07-scout-smart w08-desk-memo-in-view w09-match-chart; do
  [ -f "$TAKES/$s.png" ] || { echo "missing $s.png"; continue; }
  ffmpeg -loglevel error -y -i "$TAKES/$s.png" -q:v 2 -qmin 1 "$WEB_OUT/$s.jpg"
  cp "$TAKES/$s.png" "$DELIVER/web/"
done
for v in w01-crosshair-2x w02-type-2x w02-ask-1x w03-backtest-1x w04-paper-switch-1x w04-ticket-1x w05-portfolio-1x w07-scout-1x w08-desk-convene-1x w09-match-1x; do
  [ -f "$TAKES/$v.mp4" ] || { echo "missing $v.mp4"; continue; }
  cp "$TAKES/$v.mp4" "$WEB_OUT/" && cp "$TAKES/$v.mp4" "$DELIVER/web/"
  [ -f "$TAKES/$v.marks.json" ] && cp "$TAKES/$v.marks.json" "$DELIVER/web/" || true
done
cp "$TAKES"/*.json "$DELIVER/web/" 2>/dev/null || true

# 2x bursts → 60 fps by their own timestamps
for b in w01-composer-wait-2x w02-answer-2x; do
  node -e '
    const fs = require("fs"), path = require("path");
    const j = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const lines = [];
    j.frames.forEach((fr, i) => {
      const next = i + 1 < j.frames.length ? j.frames[i + 1].t : fr.t + 0.1;
      lines.push(`file ${JSON.stringify(path.join(j.dir, fr.file))}`.replace(/"/g, "\x27"), `duration ${Math.max(0.002, next - fr.t).toFixed(4)}`);
    });
    lines.push(`file ${JSON.stringify(path.join(j.dir, j.frames.at(-1).file))}`.replace(/"/g, "\x27"));
    fs.writeFileSync(process.argv[2], lines.join("\n"));
  ' "$TAKES/$b.burst.json" "/tmp/$b.txt"
  ffmpeg -loglevel error -y -f concat -safe 0 -i "/tmp/$b.txt" -vf "fps=60,format=yuv420p,pad=ceil(iw/2)*2:ceil(ih/2)*2" \
    -c:v libx264 -preset slow -crf 12 -movflags +faststart "$WEB_OUT/$b.mp4"
  cp "$WEB_OUT/$b.mp4" "$DELIVER/web/"
done

# phone takes → the 1200 × 2520 app area at 60 fps
for p in p01-sol-chart p02-brief p03-alert p04-portfolio p05-research; do
  [ -f "$PHONE/$p-raw.mp4" ] || { echo "missing $p-raw.mp4"; continue; }
  cp "$PHONE/$p-raw.mp4" "$DELIVER/phone/"
  ffmpeg -loglevel error -y -i "$PHONE/$p-raw.mp4" -map 0:v:0 \
    -vf "fps=60,crop=1200:2520:0:96,setsar=1,tpad=stop_mode=clone:stop_duration=4" \
    -c:v libx264 -preset slow -crf 14 -pix_fmt yuv420p -an -movflags +faststart "$PHONE_OUT/$p.mp4"
done
for s in "$PHONE"/../*.png; do :; done
ls -la "$WEB_OUT" "$PHONE_OUT" | awk '{print $5, $9}'
