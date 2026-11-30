// "Test it on paper", on the demo account, on the live website:
//   1. Strategies beside the chart: the library's first strategy opened as it
//      is (no strategy picked for its result), its market set to SOLUSDT, and
//      a real backtest run on Binance's history. 1x screencast, 2x stills.
//   2. The header's account switch moved to Paper (one click), then the
//      chart's Trade button: the order ticket on the paper account, ready,
//      with its size and its take-profit and stop-loss. Nothing is placed.
//
//   PROFILE=<signed-in profile> OUT=<dir> FRAMES=<scratch> node capture/paper.mjs [backtest|ticket|both]
import fs from "node:fs";
import path from "node:path";
import { launch, record, still, wait, park, glide, SITE, OUT } from "./lib.mjs";

const which = process.argv[2] ?? "both";
const { ctx, page } = await launch();
const rect = async (locator) => {
  const b = await locator.boundingBox();
  return b && { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
};
const geometry = {};

if (which !== "ticket") {
  await page.goto(`${SITE}/strategies`, { waitUntil: "domcontentloaded" });
  await page.locator('[id^="tv-"] iframe').first().waitFor({ state: "visible", timeout: 45_000 });
  await wait(6000);
  await page.getByRole("tab", { name: "Library" }).click();
  await wait(800);
  const card = page.locator("li", { has: page.getByRole("button", { name: "Open and backtest" }) }).first();
  geometry.strategy = (await card.locator("h3").textContent())?.trim();
  await card.getByRole("button", { name: "Open and backtest" }).click();
  await wait(900);
  const market = page.locator("label", { hasText: "Market (Binance spot)" }).locator("input:visible").first();
  await market.fill("SOLUSDT");
  await wait(300);
  await park(page);
  await still(page, "w03-strategy-ready");
  const run = page.getByRole("button", { name: "Run backtest" });
  await run.scrollIntoViewIfNeeded();
  await wait(500);
  const runBox = await run.boundingBox();
  await record(page, "w03-backtest-1x", async ({ mark }) => {
    await glide(page, { x: runBox.x - 160, y: runBox.y - 90 }, { x: runBox.x + runBox.width / 2, y: runBox.y + runBox.height / 2 }, 700, 40);
    await wait(250);
    mark("click");
    await page.mouse.click(runBox.x + runBox.width / 2, runBox.y + runBox.height / 2);
    await page.locator('section[aria-label="Backtest result"]').waitFor({ state: "visible", timeout: 120_000 });
    mark("result");
    await wait(600);
    await page.locator('section[aria-label="Backtest result"]').scrollIntoViewIfNeeded();
    await wait(1800);
  }, { size: { width: 1920, height: 1080 } });
  await park(page);
  await wait(500);
  await still(page, "w03-backtest-result");
  const result = page.locator('section[aria-label="Backtest result"]');
  geometry.result = await rect(result);
  geometry.resultText = (await result.innerText()).slice(0, 2000);
  geometry.route = await rect(page.locator('[data-shell-column="route"]').first());
  geometry.chart = await rect(page.locator('[id^="tv-"] iframe').first());
  await still(page, "w03-backtest-card", { clip: { x: geometry.result.x - 12, y: geometry.result.y - 12, width: geometry.result.w + 24, height: Math.min(1080 - geometry.result.y + 12, geometry.result.h + 24) } });
}

if (which !== "backtest") {
  await page.goto(`${SITE}/`, { waitUntil: "domcontentloaded" });
  await page.locator('[id^="tv-"] iframe').first().waitFor({ state: "visible", timeout: 45_000 });
  await wait(8000);
  const sw = page.getByRole("radiogroup", { name: "Trading account" }).first();
  await sw.waitFor({ state: "visible", timeout: 20_000 });
  const paperBtn = sw.getByRole("radio", { name: "Paper" });
  geometry.modeBefore = (await paperBtn.getAttribute("aria-checked")) === "true" ? "paper" : "live";
  // Start from Live so the one click is real; restore at the end.
  if (geometry.modeBefore === "paper") {
    await sw.getByRole("radio", { name: "Live" }).click();
    await wait(1500);
  }
  await park(page);
  geometry.switch = await rect(sw);
  const pb = await paperBtn.boundingBox();
  await record(page, "w04-paper-switch-1x", async ({ mark }) => {
    await glide(page, { x: pb.x - 220, y: pb.y + 160 }, { x: pb.x + pb.width / 2, y: pb.y + pb.height / 2 }, 800, 48);
    await wait(250);
    mark("click");
    await page.mouse.click(pb.x + pb.width / 2, pb.y + pb.height / 2);
    await wait(1600);
    // A demo account with no paper account yet is offered one ($100,000 of
    // virtual funds); claiming is the only way the switch can stand on Paper.
    const claim = page.getByRole("button", { name: "Start paper trading" });
    if ((await claim.count()) > 0 && (await claim.first().isVisible())) {
      mark("claim-dialog");
      await wait(1500);
      await still(page, "w04-claim-dialog");
      await claim.first().click();
      mark("claimed");
      await wait(2500);
    }
  }, { size: { width: 1920, height: 1080 } });
  await park(page);
  await still(page, "w04-paper-on");

  const trade = page.getByRole("button", { name: "Trade SOL", exact: true }).first();
  const tb = await trade.boundingBox();
  await record(page, "w04-ticket-1x", async ({ mark }) => {
    await glide(page, { x: tb.x - 260, y: tb.y + 220 }, { x: tb.x + tb.width / 2, y: tb.y + tb.height / 2 }, 800, 48);
    await wait(250);
    mark("click");
    await page.mouse.click(tb.x + tb.width / 2, tb.y + tb.height / 2);
    await wait(2600);
    mark("ready");
    await page.mouse.move(tb.x + tb.width / 2, tb.y - 60, { steps: 8 });
    await wait(2200);
  }, { size: { width: 1920, height: 1080 } });
  await still(page, "w04-ticket");
  const dialog = page.getByRole("dialog").first();
  geometry.ticket = await rect(dialog);
  geometry.ticketText = (await dialog.innerText().catch(() => "")).slice(0, 2000);
  geometry.modeAfter = "paper";
  console.log(geometry.ticketText);
}

fs.writeFileSync(path.join(OUT, `w03-w04-geometry-${which}.json`), JSON.stringify(geometry, null, 2));
await ctx.close();
