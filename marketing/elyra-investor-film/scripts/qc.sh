#!/usr/bin/env bash
# Checks a delivered encode: picture and audio specs, the exact frame count,
# loudness and true peak on the encoded AAC, and that no take is still a slate.
#
#   bash scripts/qc.sh <file.mp4> [wide|tall]
set -euo pipefail
cd "$(dirname "$0")/.."
F=${1:?file}
CUT=${2:-wide}
D=$(ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "$F")
fail=0
probe() { ffprobe -v error -select_streams "$1" -show_entries "$2" -of default=nw=1:nk=1 "$F"; }

W=$(probe v:0 stream=width); H=$(probe v:0 stream=height); R=$(probe v:0 stream=r_frame_rate)
N=$(ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=nb_read_frames -of default=nw=1:nk=1 "$F")
AR=$(probe a:0 stream=sample_rate); AC=$(probe a:0 stream=channels); ACODEC=$(probe a:0 stream=codec_name)
echo "picture  ${W}x${H} @ ${R}, ${N} frames, ${D} s"
VC=$(probe v:0 stream=codec_name); echo "codec    ${VC} video"
[ "$VC" = h264 ] || { echo "FAIL: expected H.264"; fail=1; }
echo "audio    ${ACODEC} ${AR} Hz, ${AC} ch"
[ "$CUT" = "wide" ] && { [ "$W" = 1920 ] && [ "$H" = 1080 ] || { echo "FAIL: expected 1920x1080"; fail=1; }; }
[ "$CUT" = "tall" ] && { [ "$W" = 1080 ] && [ "$H" = 1920 ] || { echo "FAIL: expected 1080x1920"; fail=1; }; }
[ "$R" = "60/1" ] || { echo "FAIL: expected 60 fps"; fail=1; }
[ "$N" = 4320 ] || { echo "FAIL: expected 4320 frames"; fail=1; }
[ "$AR" = 48000 ] && [ "$AC" = 2 ] && [ "$ACODEC" = aac ] || { echo "FAIL: expected stereo AAC at 48 kHz"; fail=1; }

LOUD=$(ffmpeg -hide_banner -nostats -i "$F" -map 0:a:0 -af ebur128=peak=true -f null - 2>&1 | sed -n '/Summary/,$p')
I=$(echo "$LOUD" | awk '/I:/{print $2; exit}'); TP=$(echo "$LOUD" | awk '/Peak:/{print $2; exit}')
echo "loudness ${I} LUFS integrated, ${TP} dBTP true peak (encoded AAC)"
awk -v i="$I" 'BEGIN{exit !(i >= -15 && i <= -13)}' || { echo "FAIL: integrated loudness outside -14 ± 1 LUFS"; fail=1; }
awk -v p="$TP" 'BEGIN{exit !(p <= -1.0)}' || { echo "FAIL: true peak above -1 dBTP"; fail=1; }

PENDING=$(grep -cE "missing: true *[,}]" src/shots.ts || true)
if [ "$PENDING" != "0" ]; then echo "DRAFT: $PENDING takes are still slates (src/shots.ts, missing: true)"; fail=1; fi

[ "$fail" = 0 ] && echo "QC passed" || { echo "QC: not deliverable"; exit 1; }
