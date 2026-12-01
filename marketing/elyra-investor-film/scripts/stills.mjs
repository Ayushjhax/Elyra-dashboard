// Review stills straight from the composition, plus a contact sheet.
//   node scripts/stills.mjs                  → the review set (one frame per shot) and a contact sheet
//   node scripts/stills.mjs 0 100 500        → specific frames
//   node scripts/stills.mjs poster           → the review poster (out/stills/poster.png)
// Output: out/stills/f####.jpg and out/stills/contact.jpg
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REVIEW = [
  6, 30, 60, 84, 120, 200, 310, 360, 400, 432, 470, 520, 560, 590, 598, 602, 640, 680, 740,
  800, 850, 890, 940, 990, 1040, 1070, 1100, 1130, 1180, 1230, 1260, 1284, 1308, 1332,
  1370, 1420, 1470, 1520, 1560, 1610, 1650, 1690, 1720,
  1734, 1752, 1780, 1840, 1890, 1930, 1990, 2060, 2170, 2210, 2270,
  2330, 2380, 2440, 2510, 2580, 2650, 2700, 2730, 2800, 2860,
  2920, 2960, 3000, 3050, 3100, 3140, 3180, 3204, 3228, 3280, 3336, 3354,
  3362, 3380, 3420, 3500, 3600, 3670, 3720, 3756, 3790, 3828, 3900, 3990, 4100, 4300,
];
const argv = process.argv.slice(2);
const poster = argv[0] === "poster";
const frames = !poster && argv.length ? argv.map(Number) : REVIEW;

/* Playwright's headless shell, when no browser is named: Remotion's own copy
   does not start after node_modules is cloned from another film. */
function findBrowser() {
  if (process.env.REMOTION_BROWSER) return process.env.REMOTION_BROWSER;
  const cache = path.join(os.homedir(), "Library/Caches/ms-playwright");
  if (!existsSync(cache)) return null;
  const dir = readdirSync(cache).filter((d) => d.startsWith("chromium_headless_shell-")).sort().pop();
  const bin = dir && path.join(cache, dir, "chrome-headless-shell-mac-arm64", "chrome-headless-shell");
  return bin && existsSync(bin) ? bin : null;
}
const browserExecutable = findBrowser();
const serveUrl = await bundle({ entryPoint: path.join(root, "src", "index.ts"), publicDir: path.join(root, "public") });
const out = path.join(root, "out", "stills");
mkdirSync(out, { recursive: true });

if (poster) {
  const composition = await selectComposition({ serveUrl, id: "Poster", inputProps: {}, browserExecutable });
  await renderStill({ composition, serveUrl, output: path.join(out, "poster.png"), frame: 0, inputProps: {}, imageFormat: "png", browserExecutable, chromiumOptions: { gl: "angle" }, timeoutInMilliseconds: 240_000 });
  console.log("poster: out/stills/poster.png");
  process.exit(0);
}

const inputProps = { withAudio: false };
const composition = await selectComposition({ serveUrl, id: "InvestorFilm", inputProps, browserExecutable });
for (const frame of frames) {
  const file = path.join(out, `f${String(frame).padStart(4, "0")}.jpg`);
  await renderStill({ composition, serveUrl, output: file, frame, inputProps, imageFormat: "jpeg", jpegQuality: 88, browserExecutable, chromiumOptions: { gl: "angle" }, timeoutInMilliseconds: 240_000 });
  process.stdout.write(`${frame} `);
}
process.stdout.write("\n");
if (!argv.length) {
  const w = 320, h = 180, cols = 6;
  const list = frames.map((f) => path.join(out, `f${String(f).padStart(4, "0")}.jpg`));
  for (let start = 0, sheet = 1; start < list.length; start += 36, sheet++) {
    const part = list.slice(start, start + 36);
    const inputs = part.flatMap((p) => ["-i", p]);
    const scaled = part.map((_, i) => `[${i}:v]scale=${w}:${h}[v${i}]`).join(";");
    const layout = part.map((_, i) => `${(i % cols) * w}_${Math.floor(i / cols) * h}`).join("|");
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", `${scaled};${part.map((_, i) => `[v${i}]`).join("")}xstack=inputs=${part.length}:layout=${layout}:fill=black`, path.join(out, `contact-${sheet}.jpg`)]);
    console.log(`contact sheet: out/stills/contact-${sheet}.jpg`);
  }
}
