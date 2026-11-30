// The wider world, on the demo account, on the live website. Each part is a
// 2x still of its settled state and a 1x screencast of one real interaction:
//   portfolio  /portfolio beside the chart, scrolled to its risk and exposure
//   capital    /personalized (Capital Intelligence) and its context rail
//   scout      /scout?tab=smart: the tracked cohort's signals and activity
//   desk       /desk: the desk convened on SOL, through to the chair's memo
//              (one of the account's daily sessions; research only)
//
//   PROFILE=<signed-in profile> OUT=<dir> FRAMES=<scratch> node capture/widen.mjs portfolio,capital,scout,desk
import fs from "node:fs";
import path from "node:path";
import { launch, record, still, wait, park, glide, SITE, OUT } from "./lib.mjs";

const parts = (process.argv[2] ?? "portfolio,capital,scout,desk").split(",");
const { ctx, page } = await launch();
const geometry = {};
const rect = async (locator) => {
  const b = await locator.boundingBox().catch(() => null);
  return b && { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
};
async function open(route) {
  await page.goto(`${SITE}${route}`, { waitUntil: "domcontentloaded" });
  await page.locator('[id^="tv-"] iframe').first().waitFor({ state: "visible", timeout: 45_000 }).catch(() => {});
  await wait(7000);
  await park(page);
}
/** The route's own scroll container (routes scroll inside their column). */
async function scroller() {
  return page.evaluateHandle(() => {
    const route = document.querySelector('[data-shell-column="route"]') ?? document.body;
    const all = [route, ...route.querySelectorAll("*")];
    return all.find((el) => el.scrollHeight > el.clientHeight + 8 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) ?? document.scrollingElement;
  });
}
async function smoothScroll(by, ms = 1400) {
  const el = await scroller();
  await page.evaluate(([node, by, ms]) => new Promise((done) => {
    const from = node.scrollTop, t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      node.scrollTop = from + by * e;
      if (t < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  }), [el, by, ms]);
}

if (parts.includes("portfolio")) {
  await open("/portfolio");
  await still(page, "w05-portfolio");
  geometry.portfolioRoute = await rect(page.locator('[data-shell-column="route"]').first());
  await record(page, "w05-portfolio-1x", async ({ mark }) => {
    await wait(600);
    mark("scroll");
    await smoothScroll(520, 1600);
    await wait(1600);
  }, { size: { width: 1920, height: 1080 } });
  await still(page, "w05-portfolio-scrolled");
  geometry.portfolioText = (await page.locator('[data-shell-column="route"]').first().innerText().catch(() => "")).slice(0, 3000);
}

if (parts.includes("capital")) {
  await open("/personalized");
  await still(page, "w06-capital");
  geometry.capitalText = (await page.locator("main").first().innerText().catch(() => "")).slice(0, 3000);
}

if (parts.includes("scout")) {
  await open("/scout?tab=smart");
  await wait(6000);
  await still(page, "w07-scout-smart");
  await record(page, "w07-scout-1x", async ({ mark }) => {
    await wait(500);
    mark("scroll");
    await smoothScroll(420, 1500);
    await wait(1500);
  }, { size: { width: 1920, height: 1080 } });
  await still(page, "w07-scout-smart-scrolled");
  geometry.scoutRoute = await rect(page.locator('[data-shell-column="route"]').first());
  geometry.scoutText = (await page.locator("#scout-panel").innerText().catch(() => "")).slice(0, 3000);
}

if (parts.includes("desk")) {
  await open("/desk");
  await still(page, "w08-desk-before");
  geometry.deskBefore = (await page.locator('[data-shell-column="route"]').first().innerText().catch(() => "")).slice(0, 2000);
  const market = page.locator("#desk-market");
  if ((await market.count()) > 0) {
    const options = await market.locator("option").allTextContents();
    const sol = options.find((o) => /^SOL\b/.test(o.trim()));
    if (sol) await market.selectOption({ label: sol });
  }
  const convene = page.getByRole("button", { name: "Convene the desk" });
  if ((await convene.count()) > 0 && (await convene.isEnabled())) {
    const cb = await convene.boundingBox();
    await record(page, "w08-desk-convene-1x", async ({ mark }) => {
      await glide(page, { x: cb.x - 200, y: cb.y - 120 }, { x: cb.x + cb.width / 2, y: cb.y + cb.height / 2 }, 700, 40);
      mark("click");
      await page.mouse.click(cb.x + cb.width / 2, cb.y + cb.height / 2);
      await wait(6000);
    }, { size: { width: 1920, height: 1080 } });
    // The session runs server side; follow it to the memo.
    const started = Date.now();
    while (Date.now() - started < 420_000) {
      const text = await page.locator('[data-shell-column="route"]').first().innerText().catch(() => "");
      if (/The chair's memo|The desk's summary/.test(text) && !/The desk is in session/.test(text)) break;
      await wait(5000);
    }
    await wait(1500);
  }
  await park(page);
  await still(page, "w08-desk-memo");
  const memo = page.getByRole("heading", { name: /The chair's memo|The desk's summary/ }).first();
  if ((await memo.count()) > 0) {
    await memo.scrollIntoViewIfNeeded();
    await wait(800);
    await still(page, "w08-desk-memo-in-view");
    geometry.memoHeading = await rect(memo);
  }
  geometry.deskText = (await page.locator('[data-shell-column="route"]').first().innerText().catch(() => "")).slice(0, 4000);
}

fs.writeFileSync(path.join(OUT, `w05-w08-geometry-${parts.join("-")}.json`), JSON.stringify(geometry, null, 2));
await ctx.close();
