// Times the Ask burst to the film. The burst is timestamped 2x screenshots of
// the Elyra panel (capture/lib.mjs burst()); this writes a 60 fps clip whose
// frame n is the last screenshot taken at or before source time map(n).
//
// The map is piecewise linear, from film frames (cues.json ask.*) to source
// seconds (the burst's own marks and the first words, read off its frames):
//   before the send    real time
//   send → first words the team's 22.7 s of work, compressed into 0.7 s
//   first words → done the reply streaming, at about nine times speed
//   after done         real time
// Nothing is redrawn or reordered; only the waiting is shortened.
//
//   node scripts/ask-clip.mjs <burst.json> <out.mp4>
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const cues = JSON.parse(fs.readFileSync(new URL("../src/cues.json", import.meta.url), "utf8"));
const [burstFile, out] = process.argv.slice(2);
const burst = JSON.parse(fs.readFileSync(burstFile, "utf8"));
const frames = burst.frames;

export const ASK_CLIP_FROM = cues.ask.send - 30; // the clip's first film frame
const FIRST_WORDS = 23.3; // seconds into the burst: the reply's first line (frames 000490–000502)
const knots = [
  [cues.ask.send, burst.marks.send],
  [cues.ask.firstWords, FIRST_WORDS],
  [cues.ask.done, burst.marks.done],
];
function sourceAt(f) {
  if (f <= knots[0][0]) return Math.max(0, knots[0][1] - (knots[0][0] - f) / 60);
  for (let i = 1; i < knots.length; i++) {
    if (f <= knots[i][0]) {
      const [fa, ta] = knots[i - 1], [fb, tb] = knots[i];
      return ta + ((f - fa) / (fb - fa)) * (tb - ta);
    }
  }
  const [fl, tl] = knots[knots.length - 1];
  return tl + (f - fl) / 60;
}

const end = cues.ask.punch + 30; // a handle past the punch-in
const lines = [];
for (let f = ASK_CLIP_FROM; f < end; f++) {
  const t = Math.min(sourceAt(f), frames.at(-1).t);
  let pick = frames[0];
  for (const fr of frames) { if (fr.t <= t + 1e-6) pick = fr; else break; }
  lines.push(`file '${path.join(burst.dir, pick.file)}'`, "duration 0.0166667");
}
lines.push(`file '${path.join(burst.dir, frames.at(-1).file)}'`);
const list = path.join(path.dirname(out), `.ask-clip-${process.pid}.txt`);
fs.writeFileSync(list, lines.join("\n"));
const r = spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", list,
  "-vf", "fps=60,format=yuv420p,pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264", "-preset", "slow", "-crf", "12",
  "-movflags", "+faststart", out], { stdio: "inherit" });
fs.rmSync(list, { force: true });
if (r.status !== 0) process.exit(r.status ?? 1);
console.log(`wrote ${out}: film frames ${ASK_CLIP_FROM}–${end}`);
