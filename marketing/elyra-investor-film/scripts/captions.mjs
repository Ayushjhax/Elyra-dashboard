// Writes the captions for the narration the film uses: one line, voice 07
// over the close. Placement comes from src/cues.json, the speech inside the
// clip from audio/vo-timing.json.
//   output/elyra-investor-film/captions/elyra-investor-film.{srt,vtt}
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cues = JSON.parse(fs.readFileSync(path.join(root, "src/cues.json"), "utf8"));
const timing = JSON.parse(fs.readFileSync(path.join(root, "audio/vo-timing.json"), "utf8"));
const out = path.resolve(root, "../../output/elyra-investor-film/captions");
fs.mkdirSync(out, { recursive: true });

const stamp = (t, sep) => {
  const ms = Math.round(t * 1000);
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000), r = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}${sep}${String(r).padStart(3, "0")}`;
};
const lines = Object.entries(cues.vo).map(([id, v]) => {
  const t0 = v.at / 60 + timing[id].speech[0];
  const t1 = Math.min(72, v.at / 60 + timing[id].speech[1] + 0.45);
  return { text: timing[id].text, start: t0, end: t1 };
});
fs.writeFileSync(path.join(out, "elyra-investor-film.srt"), lines.map((l, i) => `${i + 1}\n${stamp(l.start, ",")} --> ${stamp(l.end, ",")}\n${l.text}\n`).join("\n"));
fs.writeFileSync(path.join(out, "elyra-investor-film.vtt"), "WEBVTT\n\n" + lines.map((l) => `${stamp(l.start, ".")} --> ${stamp(l.end, ".")}\n${l.text}\n`).join("\n"));
console.log(lines.map((l) => `${l.start.toFixed(2)}–${l.end.toFixed(2)} ${l.text}`).join("\n"));
