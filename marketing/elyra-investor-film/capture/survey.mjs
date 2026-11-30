// Visits every surface the investor film covers, on the demo account, and
// saves a 1x screen and the page's visible text, so the shot list is planned
// from what the product actually shows today.
//
//   PROFILE=<signed-in profile> OUT=<dir> node capture/survey.mjs [filter]
import fs from "node:fs";
import path from "node:path";
import { launch, wait, park, SITE, OUT } from "./lib.mjs";

export const SURFACES = [
  ["workspace", "/"],
  ...["reports", "backtests", "prediction", "recap", "signals", "insiders", "arbitrage", "sentiment", "yield", "unlocks"].map((t) => [`research-${t}`, `/research?tab=${t}`]),
  ["briefing", "/briefing"],
  ["markets", "/markets"],
  ["stocks", "/stocks"],
  ...["read", "smart", "autobuys", "polyscan", "baskets"].map((t) => [`scout-${t}`, `/scout?tab=${t}`]),
  ["portfolio", "/portfolio"],
  ["assets", "/assets"],
  ["capital", "/personalized"],
  ["invest", "/invest"],
  ["strategies", "/strategies"],
  ["automation", "/automation"],
  ["copy", "/automation/copy"],
  ["funds", "/funds"],
  ["agents", "/agents"],
  ["desk", "/desk"],
  ...["today", "puzzle", "league", "calls", "trades", "ladder"].map((t) => [`arena-${t}`, `/arena?tab=${t}`]),
  ["events", "/events"],
  ["referrals", "/referrals"],
];

const filter = process.argv[2];
const { ctx, page } = await launch({ scale: 1 });
const dir = path.join(OUT, "survey");
fs.mkdirSync(dir, { recursive: true });
const report = {};
for (const [name, route] of SURFACES) {
  if (filter && !name.includes(filter)) continue;
  try {
    await page.goto(`${SITE}${route}`, { waitUntil: "domcontentloaded", timeout: 45_000 });
    await wait(6500);
    await park(page);
    await page.screenshot({ path: path.join(dir, `${name}.jpg`), type: "jpeg", quality: 80 });
    const text = await page.evaluate(() => {
      const route = document.querySelector('[data-shell-column="route"]') ?? document.querySelector("main") ?? document.body;
      return (route.innerText || "").replace(/\n{2,}/g, "\n").slice(0, 1400);
    });
    report[name] = { route, text };
    console.log("ok", name);
  } catch (error) {
    report[name] = { route, error: String(error).slice(0, 200) };
    console.log("fail", name, String(error).slice(0, 120));
  }
}
// The Chinese workspace and the Telegram Mini App
try {
  await ctx.addCookies([{ name: "elyra-locale", value: "zh-CN", url: SITE }]);
  await page.goto(`${SITE}/`, { waitUntil: "domcontentloaded" });
  await wait(8000);
  await park(page);
  await page.screenshot({ path: path.join(dir, "workspace-zh.jpg"), type: "jpeg", quality: 80 });
  report["workspace-zh"] = { route: "/ (zh-CN)" };
  await ctx.clearCookies({ name: "elyra-locale" });
} catch (error) { report["workspace-zh"] = { error: String(error).slice(0, 200) }; }
try {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${SITE}/telegram`, { waitUntil: "domcontentloaded" });
  await wait(7000);
  await page.screenshot({ path: path.join(dir, "telegram.jpg"), type: "jpeg", quality: 80 });
  report.telegram = { route: "/telegram", text: (await page.evaluate(() => document.body.innerText)).slice(0, 800) };
} catch (error) { report.telegram = { error: String(error).slice(0, 200) }; }
fs.writeFileSync(path.join(dir, "survey.json"), JSON.stringify(report, null, 2));
await ctx.close();
