#!/usr/bin/env bash
# The Seeker takes, recorded natively over USB with scrcpy while adb drives
# the app (Elyra 1.0.1, signed in to the demo account). Each take keeps a
# second or more of steady picture either side of its interaction.
#
#   OUT=<dir> bash capture/phone.sh <take>
#   takes: sol | brief | alert | portfolio | research | ask
#
# Coordinates are the app's own controls on the Seeker (1200 × 2670), read
# from `adb shell uiautomator dump`. Nothing is saved, sent or signed: the
# alert is left as a draft and the sheet is closed without "Set alert".
set -euo pipefail
OUT=${OUT:?set OUT}
mkdir -p "$OUT"
take=${1:?take}

rec() { # rec <file> <seconds>: native screen, 60 fps target, no audio
  # scrcpy 5.0.1 sometimes dies on its first start after an idle spell; retry
  for attempt in 1 2 3; do
    scrcpy --no-audio --no-window --max-fps=60 -b 24M --record="$OUT/$1" --time-limit="$2" >/dev/null 2>&1 &
    REC=$!
    sleep 1.4
    if kill -0 "$REC" 2>/dev/null; then return 0; fi
    echo "scrcpy did not start (attempt $attempt); retrying"
    sleep 1
  done
  echo "scrcpy would not start"; exit 1
}
tap() { adb shell input tap "$1" "$2"; }
swipe() { adb shell input swipe "$1" "$2" "$3" "$4" "${5:-600}"; }
finish() { wait "$REC" || true; echo "recorded $OUT/$1"; }

case "$take" in
  sol) # SOL on 1H, held (shot in the same minute as capture/match.mjs)
    rec p01-sol-chart-raw.mp4 14; sleep 12; finish p01-sol-chart-raw.mp4 ;;
  brief) # from the chart down to SOL's decision brief, held
    rec p02-brief-raw.mp4 13; sleep 1.5
    swipe 600 2150 600 700 1400; sleep 1.2
    swipe 600 2000 600 1100 900; sleep 7.5
    finish p02-brief-raw.mp4
    swipe 600 700 600 2400 500; swipe 600 700 600 2400 500 ;;
  alert) # the bell, the film's level typed, the draft held; never set
    rec p03-alert-raw.mp4 18; sleep 1.5
    tap 948 182; sleep 1.7                     # Price alerts (the bell): the sheet, Rises above already chosen
    tap 594 1800; sleep 0.9                    # Alert price in USD: the number pad opens over it
    adb shell input keyevent 123; adb shell input keyevent 67 67 67 67 67 67 67 67 67 67 67 67
    sleep 0.3
    for ch in 7 1 . 1 3 3 3; do adb shell input text "$ch"; sleep 0.16; done
    sleep 0.4
    adb shell input keyevent 4; sleep 7        # Back hides the pad (never the ✓ key, which could submit): 71.1333 held
    finish p03-alert-raw.mp4
    tap 1114 1253 ;;                           # close the sheet; nothing was set
  portfolio) # the Portfolio tab: the account's holdings and exposure
    tap 360 2525; sleep 3
    rec p04-portfolio-raw.mp4 9; sleep 2
    swipe 600 1900 600 1300 1200; sleep 4.5
    finish p04-portfolio-raw.mp4 ;;
  research) # the Research tab
    tap 840 2525; sleep 3
    rec p05-research-raw.mp4 9; sleep 2
    swipe 600 1900 600 1300 1200; sleep 4.5
    finish p05-research-raw.mp4 ;;
  ask) # the Elyra tab: the conversation on the phone
    tap 600 2525; sleep 3
    rec p06-ask-raw.mp4 9; sleep 7.5
    finish p06-ask-raw.mp4 ;;
  *) echo "unknown take $take"; exit 1 ;;
esac
