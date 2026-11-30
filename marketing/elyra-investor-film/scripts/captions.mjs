// Writes the captions for the voiced cut from the voice placements in
// src/cues.json and the speech inside each clip (audio/vo-timing.json):
//   output/elyra-launch-film/captions/elyra-launch-film-{live,prerelease}.{srt,vtt}
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cues = JSON.parse(fs.readFileSync(path.join(root, "src/cues.json"), "utf8"));
const timing = JSON.parse(fs.readFileSync(path.join(root, "audio/vo-timing.json"), "utf8"));
const out = path.resolve(root, "../../output/elyra-launch-film/captions");
fs.mkdirSync(out, { recursive: true });

const stamp = (t, sep) => {
  const ms = Math.round(t * 1000);
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000), r = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}${sep}${String(r).padStart(3, "0")}`;
};

for (const card of ["live", "prerelease"]) {
  const lines = Object.entries(cues.vo)
    .filter(([, v]) => card === "live" || !v.liveOnly)
    .map(([id, v]) => {
      const t0 = v.at / 60 + timing[id].speech[0];
      const t1 = v.at / 60 + timing[id].speech[1];
      return { id, text: timing[id].text, start: t0, end: Math.max(t1 + 0.45, t0 + 1.3) };
    });
  // the two halves of line 02 read as one caption
  const merged = [];
  for (const l of lines) {
    const prev = merged.at(-1);
    if (prev && prev.id.startsWith("02-") && l.id.startsWith("02-")) { prev.text += " " + l.text; prev.end = l.end; }
    else merged.push({ ...l });
  }
  for (let i = 0; i < merged.length - 1; i++) merged[i].end = Math.min(merged[i].end, merged[i + 1].start - 0.05);
  const srt = merged.map((l, i) => `${i + 1}\n${stamp(l.start, ",")} --> ${stamp(l.end, ",")}\n${l.text}\n`).join("\n");
  const vtt = "WEBVTT\n\n" + merged.map((l) => `${stamp(l.start, ".")} --> ${stamp(l.end, ".")}\n${l.text}\n`).join("\n");
  fs.writeFileSync(path.join(out, `elyra-launch-film-${card}.srt`), srt);
  fs.writeFileSync(path.join(out, `elyra-launch-film-${card}.vtt`), vtt);
  console.log(card, merged.map((l) => `${l.start.toFixed(2)}–${l.end.toFixed(2)} ${l.text}`).join("\n  "));
}
