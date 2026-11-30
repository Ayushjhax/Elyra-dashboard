// Measures the workspace's regions (CSS pixels, 1920 × 1080 viewport) so the
// film's cameras are set from the real layout, not guessed.
//
//   PROFILE=<profile dir> OUT=<dir> node capture/measure.mjs [route]
import { launch, wait, park, SITE, OUT } from "./lib.mjs";
import fs from "node:fs";
import path from "node:path";

const route = process.argv[2] ?? "/";
const { ctx, page } = await launch({ scale: 1 });
await page.goto(`${SITE}${route}`, { waitUntil: "domcontentloaded" });
await page.locator('[id^="tv-"] iframe').first().waitFor({ state: "visible", timeout: 45_000 }).catch(() => {});
await wait(7000);
await park(page);
const regions = await page.evaluate(() => {
  const r = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
  };
  const q = (s) => document.querySelector(s);
  const byText = (sel, text) => [...document.querySelectorAll(sel)].find((e) => e.textContent?.trim().startsWith(text));
  return {
    header: r(q("header")),
    chartFrame: r(q('[id^="tv-"] iframe')),
    chartCard: r(q('[id^="tv-"]')?.closest("section, article, div[class*='rounded']")),
    agent: r(q('[aria-label="Elyra intelligence"]')),
    composer: r(q("[data-composer-input]")),
    composerForm: r(q("[data-composer-input]")?.closest("form")),
    conversation: r(q('[aria-label="Conversation"]')),
    decisionBrief: r(byText("section, div", "Decision brief")),
    watchlist: r(byText("section, div", "Watchlist")),
    tradeButton: r([...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Trade")),
    priceHeader: r(byText("div", "SOL / USD")),
  };
});
const file = path.join(OUT, `regions${route.replace(/\W+/g, "-")}.json`);
fs.writeFileSync(file, JSON.stringify(regions, null, 2));
console.log(JSON.stringify(regions, null, 2));
await ctx.close();
