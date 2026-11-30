// The opening: the live SOL chart with the crosshair moved once (a 2x
// frame-by-frame sequence), the workspace as a 2x still, and Ask Elyra's
// composer waiting with its caret (a 2x burst).
//
//   PROFILE=<profile dir> OUT=<dir> FRAMES=<scratch> node capture/chart.mjs
import fs from "node:fs";
import path from "node:path";
import { launch, sequence, burst, still, wait, park, SITE, OUT } from "./lib.mjs";

const { ctx, page } = await launch();
await page.goto(`${SITE}/`, { waitUntil: "domcontentloaded" });

// TradingView injects its iframe into the chart card; give the candles time.
const frame = page.locator('[id^="tv-"] iframe').first();
await frame.waitFor({ state: "visible", timeout: 45_000 });
await wait(10_000);
await park(page);
const box = await frame.boundingBox();
await still(page, "w01-workspace");

// The crosshair. The site guards the embedded chart until it is clicked (a
// scroll over it would otherwise zoom it), so the take is: the pointer rests
// on the plot with the hint showing, one click engages the chart, then the
// crosshair travels once across the recent swing and settles on the latest
// bar. One screenshot per film frame.
const from = { x: box.x + box.width * 0.6, y: box.y + box.height * 0.38 };
const to = { x: box.x + box.width * 0.885, y: box.y + box.height * 0.575 };
const N = 176, CLICK = 16, MOVE_FROM = 30, MOVE_TO = 124;
await page.mouse.move(from.x - 30, from.y - 20, { steps: 4 });
await page.mouse.move(from.x, from.y, { steps: 4 });
await wait(600);
await sequence(page, "w01-crosshair-2x", N, async (i) => {
  if (i === CLICK) {
    await page.mouse.click(from.x, from.y);
    await wait(120);
    await page.mouse.move(from.x + 1, from.y);
    return;
  }
  if (i < MOVE_FROM) return;
  const t = Math.min(1, (i - MOVE_FROM) / (MOVE_TO - MOVE_FROM));
  const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  await page.mouse.move(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e);
});
await still(page, "w01-crosshair-end");
await park(page);

// The composer, waiting: focused, empty, its caret blinking.
const composer = page.locator("[data-composer-input]");
await composer.click();
await wait(300);
const form = await composer.locator("xpath=ancestor::form[1]").boundingBox();
const clip = { x: Math.max(0, form.x - 220), y: Math.max(0, form.y - 260), width: Math.min(1920 - Math.max(0, form.x - 220), form.width + 240), height: Math.min(1080 - Math.max(0, form.y - 260), form.height + 300) };
const b = await burst(page, "w01-composer-wait-2x", async () => { await wait(3600); }, { clip, every: 60 });
fs.writeFileSync(path.join(OUT, "w01-geometry.json"), JSON.stringify({ chartFrame: box, crosshair: { from, to, N, CLICK, MOVE_FROM, MOVE_TO }, composerClip: clip, composerForm: form, burstFrames: b.frames.length }, null, 2));
await ctx.close();
