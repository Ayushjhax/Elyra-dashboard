// Review stills straight from the composition, plus a contact sheet.
//   node scripts/stills.mjs                     → the review set, both cuts
//   node scripts/stills.mjs wide 0 100 500      → specific frames of one cut
//   CARD=live node scripts/stills.mjs …         → the live end card
// Output: out/stills/<cut>/f####.jpg and out/stills/<cut>-contact.jpg
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REVIEW = [
  4, 40, 96, 130, 196, 222, 262, 300, 340, 390, 430, 470, 520, 590, 640, 690,
  720, 760, 800, 840, 880, 920, 980, 1060, 1150, 1220, 1300, 1400, 1480, 1580,
  1640, 1680, 1694, 1702, 1730, 1760, 1850, 1980, 2100, 2240, 2300, 2420, 2560,
  2640, 2760, 2900, 2990, 3010, 3150, 3299,
];
const argv = process.argv.slice(2);
const cuts = argv[0] === "wide" || argv[0] === "tall" ? [argv.shift()] : ["wide", "tall"];
const frames = argv.length ? argv.map(Number) : REVIEW;
const card = process.env.CARD === "live" ? "live" : "prerelease";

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
for (const cut of cuts) {
  const id = cut === "wide" ? "LaunchFilm" : "LaunchFilmVertical";
  const inputProps = { layout: cut, card, withAudio: false };
  const composition = await selectComposition({ serveUrl, id, inputProps, browserExecutable });
  const out = path.join(root, "out", "stills", cut);
  mkdirSync(out, { recursive: true });
  for (const frame of frames) {
    const file = path.join(out, `f${String(frame).padStart(4, "0")}.jpg`);
    await renderStill({ composition, serveUrl, output: file, frame, inputProps, imageFormat: "jpeg", jpegQuality: 88, browserExecutable, chromiumOptions: { gl: "angle" }, timeoutInMilliseconds: 240_000 });
    process.stdout.write(`${frame} `);
  }
  process.stdout.write("\n");
  if (!argv.length) {
    const w = cut === "wide" ? 384 : 216, h = cut === "wide" ? 216 : 384, cols = cut === "wide" ? 6 : 10;
    const list = frames.map((f) => path.join(out, `f${String(f).padStart(4, "0")}.jpg`));
    const inputs = list.flatMap((p) => ["-i", p]);
    const scaled = list.map((_, i) => `[${i}:v]scale=${w}:${h}[v${i}]`).join(";");
    const layout = list.map((_, i) => `${(i % cols) * w}_${Math.floor(i / cols) * h}`).join("|");
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", `${scaled};${list.map((_, i) => `[v${i}]`).join("")}xstack=inputs=${list.length}:layout=${layout}:fill=black`, path.join(root, "out", "stills", `${cut}-contact.jpg`)]);
    console.log(`contact sheet: out/stills/${cut}-contact.jpg`);
  }
}
