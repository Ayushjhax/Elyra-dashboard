// Shared capture helpers for the launch film's web takes.
//
// Every take is the live website (https://try.getelyra.xyz) signed in to the
// demo account, driven headless by playwright-core. The signed-in browser
// profile lives in the session's scratch folder (PROFILE), never in the repo.
//
//   stills:     page.screenshot at 2x (3840 × 2160 for a 1920 × 1080 viewport)
//   recordings: Playwright's screencast (JPEG frames with timestamps), written
//               to disk and conformed to constant 60 fps by ffmpeg, with the
//               first frame held so a take always starts on a steady picture.
import { chromium } from "playwright-core";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const SITE = process.env.SITE ?? "https://try.getelyra.xyz";
export const PROFILE = process.env.PROFILE;
export const OUT = process.env.OUT ?? path.resolve("out/capture");
export const VIEW = { width: 1920, height: 1080 };

if (!PROFILE) throw new Error("Set PROFILE to the signed-in browser profile folder.");
fs.mkdirSync(OUT, { recursive: true });

export async function launch({ headless = true, scale = 2, viewport = VIEW, args = [], permissions = [] } = {}) {
  const ctx = await chromium.launchPersistentContext(PROFILE, {
    headless,
    viewport,
    deviceScaleFactor: scale,
    colorScheme: "dark",
    locale: "en-US",
    timezoneId: "UTC",
    reducedMotion: "no-preference",
    args,
    permissions,
  });
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  page.setDefaultTimeout(30_000);
  return { ctx, page };
}

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function still(page, name, opts = {}) {
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file, animations: "allow", caret: "initial", ...opts });
  console.log("still", file);
  return file;
}

/**
 * Records the page while `body` runs. Frames land in OUT/<name>-frames with
 * their timestamps, then become OUT/<name>.mp4 at a constant 60 fps.
 * Returns marks: named offsets (seconds from the first frame) set by body.
 */
export async function record(page, name, body, { size = { width: 3840, height: 2160 }, quality = 92, lead = 1200, tail = 1200 } = {}) {
  // Raw JPEG frames are scratch: FRAMES (default OUT) holds them until conformed.
  const dir = path.join(process.env.FRAMES ?? OUT, `${name}-frames`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const frames = [];
  const writes = [];
  let t0 = null;
  const disposable = await page.screencast.start({
    size,
    quality,
    onFrame: ({ data, timestamp }) => {
      if (t0 === null) t0 = timestamp;
      const file = path.join(dir, `${String(frames.length).padStart(6, "0")}.jpg`);
      frames.push({ file, t: (timestamp - t0) / 1000 });
      writes.push(fs.promises.writeFile(file, data));
    },
  });
  const started = Date.now();
  const marks = {};
  const mark = (label) => {
    marks[label] = (Date.now() - started) / 1000;
    console.log(`  mark ${label} @ ${marks[label].toFixed(2)}s`);
  };
  await wait(lead);
  mark("start");
  try {
    await body({ mark });
  } finally {
    await wait(tail);
    mark("end");
    await page.screencast.stop();
    if (disposable && typeof disposable[Symbol.asyncDispose] === "function") await disposable[Symbol.asyncDispose]().catch(() => {});
    await Promise.all(writes);
  }
  conform(name, dir, frames);
  fs.writeFileSync(path.join(OUT, `${name}.marks.json`), JSON.stringify({ marks, frames: frames.length, seconds: frames.at(-1)?.t ?? 0 }, null, 2));
  return marks;
}

/** Variable-rate screencast frames → constant 60 fps H.264, near-lossless. */
function conform(name, dir, frames) {
  if (frames.length === 0) throw new Error(`no frames recorded for ${name}`);
  const list = path.join(dir, "list.txt");
  const lines = [];
  for (let i = 0; i < frames.length; i++) {
    const next = i + 1 < frames.length ? frames[i + 1].t : frames[i].t + 1 / 30;
    lines.push(`file '${frames[i].file}'`, `duration ${Math.max(1 / 600, next - frames[i].t).toFixed(5)}`);
  }
  lines.push(`file '${frames.at(-1).file}'`);
  fs.writeFileSync(list, lines.join("\n"));
  const out = path.join(OUT, `${name}.mp4`);
  const r = spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", list,
    "-vf", "fps=60,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "12", "-movflags", "+faststart", out], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr);
  const span = frames.at(-1).t;
  console.log(`take ${out}: ${frames.length} frames over ${span.toFixed(2)}s (${(frames.length / Math.max(span, 0.01)).toFixed(1)} fps captured)`);
}

/**
 * Frame-by-frame capture at full device resolution, for deterministic moves
 * (the pointer, typing): `step(i)` sets up frame i, then the page is shot.
 * Assembled at 60 fps, one screenshot per film frame, so a 2x take is as
 * smooth as a live recording and sharp enough to push into.
 */
export async function sequence(page, name, count, step, { clip, settle = 24, quality = 94 } = {}) {
  const dir = path.join(process.env.FRAMES ?? OUT, `${name}-seq`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < count; i++) {
    await step(i);
    await wait(settle);
    await page.screenshot({ path: path.join(dir, `${String(i).padStart(6, "0")}.jpg`), type: "jpeg", quality, clip, scale: "device", animations: "allow", caret: "initial" });
  }
  const out = path.join(OUT, `${name}.mp4`);
  const r = spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-framerate", "60", "-i", path.join(dir, "%06d.jpg"),
    "-vf", "format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "12", "-movflags", "+faststart", out], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr);
  console.log(`sequence ${out}: ${count} frames`);
  return out;
}

/**
 * Shoots the page (or a clip of it) as fast as it can while `body` runs, at
 * device resolution, keeping each frame's time. For a live process that
 * cannot be stepped (a streamed answer). Returns the frame list; the edit
 * retimes it.
 */
export async function burst(page, name, body, { clip, quality = 92, every = 0 } = {}) {
  const dir = path.join(process.env.FRAMES ?? OUT, `${name}-burst`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const frames = [];
  let running = true;
  const t0 = Date.now();
  const loop = (async () => {
    while (running) {
      const file = path.join(dir, `${String(frames.length).padStart(6, "0")}.jpg`);
      const t = (Date.now() - t0) / 1000;
      try {
        await page.screenshot({ path: file, type: "jpeg", quality, clip, scale: "device", animations: "allow", caret: "initial", timeout: 10_000 });
        frames.push({ file: path.basename(file), t });
      } catch {
        /* a navigation or a slow frame: skip it */
      }
      if (every > 0) await wait(every);
    }
  })();
  const marks = {};
  const mark = (label) => {
    marks[label] = (Date.now() - t0) / 1000;
    console.log(`  mark ${label} @ ${marks[label].toFixed(2)}s`);
  };
  try {
    await body({ mark });
  } finally {
    running = false;
    await loop;
  }
  fs.writeFileSync(path.join(OUT, `${name}.burst.json`), JSON.stringify({ dir, marks, frames }, null, 2));
  console.log(`burst ${name}: ${frames.length} frames over ${frames.at(-1)?.t.toFixed(1)}s`);
  return { dir, marks, frames };
}

/** Types like a person: a steady cadence with small, seeded variation. */
export async function typeHuman(page, text, { base = 38, jitter = 22, seed = 7 } = {}) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (const ch of text) {
    await page.keyboard.type(ch);
    await wait(base + jitter * rnd() + (ch === " " ? 18 : 0) + (/[,.?]/.test(ch) ? 90 : 0));
  }
}

/** Moves the pointer along a smooth path, in CSS pixels. */
export async function glide(page, from, to, ms = 1200, steps = 60) {
  await page.mouse.move(from.x, from.y);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    await page.mouse.move(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e);
    await wait(ms / steps);
  }
}

/** Keeps the pointer out of the TradingView iframe so Radix tooltips still reset. */
export async function park(page) {
  await page.mouse.move(700, 18, { steps: 6 });
}
