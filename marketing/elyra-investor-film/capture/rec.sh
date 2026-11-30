#!/usr/bin/env bash
# Starts a native Seeker recording and returns once it is really recording.
#
#   bash capture/rec.sh <out.mkv> <seconds>
#
# scrcpy 5.0.1 sometimes dies on its first start after an idle spell, so this
# relaunches it (up to five times) until it is still running after 2.5 s.
# Matroska survives an interrupted recording; prepare-captures conforms it.
# The recorder keeps running in the background for <seconds>.
set -uo pipefail
out=${1:?out file}
secs=${2:?seconds}
log="$out.log"
for attempt in 1 2 3 4 5; do
  rm -f "$out" "$log"
  nohup scrcpy --no-audio --no-window --max-fps=60 -b 24M --record="$out" --record-format=mkv --time-limit="$secs" >"$log" 2>&1 &
  pid=$!
  # its log is buffered when redirected, so the test is survival: the crash
  # always comes within the first second
  sleep 2.5
  if kill -0 "$pid" 2>/dev/null; then echo "recording $out (attempt $attempt, pid $pid)"; exit 0; fi
  echo "scrcpy did not start (attempt $attempt)" >&2
  sleep 1
done
echo "scrcpy would not start" >&2
exit 1
