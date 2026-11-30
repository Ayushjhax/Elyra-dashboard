// The desktop half of the match cut: the live SOL chart on 1h as a 2x still
// and a short 1x screencast, shot in the same minute as the Seeker's SOL
// chart (capture/phone.sh sol). Writes the chart's box beside the takes.
//
//   PROFILE=<profile dir> OUT=<dir> node capture/match.mjs
import fs from "node:fs";
import path from "node:path";
import { launch, record, still, wait, park, SITE, OUT } from "./lib.mjs";

const { ctx, page } = await launch();
await page.goto(`${SITE}/`, { waitUntil: "domcontentloaded" });
const frame = page.locator('[id^="tv-"] iframe').first();
await frame.waitFor({ state: "visible", timeout: 45_000 });
await wait(9000);
await park(page);
const pivots = page.getByRole("button", { name: "Pivots", exact: true });
if ((await pivots.count()) > 0 && (await pivots.getAttribute("aria-expanded")) !== "true") {
  await pivots.click();
  await wait(1500);
  await park(page);
}
const at = new Date().toISOString();
await still(page, "w09-match-chart");
await record(page, "w09-match-1x", async () => { await wait(5000); }, { size: { width: 1920, height: 1080 }, lead: 300, tail: 300 });
const box = await frame.boundingBox();
const pivotRow = await page.locator("text=Pivots · prior day").first().boundingBox().catch(() => null);
fs.writeFileSync(path.join(OUT, "w09-match.json"), JSON.stringify({ at, chartFrame: box, pivotRow }, null, 2));
console.log("match still at", at, JSON.stringify(box));
await ctx.close();
