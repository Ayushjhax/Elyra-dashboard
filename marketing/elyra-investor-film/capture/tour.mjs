// The investor film's web takes, on the demo account, on the live website.
// Each section saves 2x stills (3840 × 2160) and, where the film needs an
// interaction, a 1x screencast, plus the CSS boxes of the elements the edit
// crops to (geometry.json). Nothing is placed, signed, launched or granted:
// orders stay on Paper or unsubmitted, the fund and the mandate stay drafts.
//
//   PROFILE=<signed-in profile> OUT=<dir> FRAMES=<scratch> node capture/tour.mjs <section>[,<section>…]
//   sections: workspace ask voice attach research markets scout capital
//             strategy funds agentkey agents desk arena reach
import fs from "node:fs";
import path from "node:path";
import { launch, record, still, burst, wait, park, glide, SITE, OUT } from "./lib.mjs";

const sections = (process.argv[2] ?? "").split(",").filter(Boolean);
const geoFile = path.join(OUT, "geometry.json");
const geo = fs.existsSync(geoFile) ? JSON.parse(fs.readFileSync(geoFile, "utf8")) : {};
const save = () => fs.writeFileSync(geoFile, JSON.stringify(geo, null, 2));

async function boxOf(locator) {
  const b = await locator.first().boundingBox().catch(() => null);
  return b && { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
}
async function boxes(page, name, map) {
  geo[name] = geo[name] ?? {};
  for (const [key, locator] of Object.entries(map)) geo[name][key] = await boxOf(typeof locator === "string" ? page.getByText(locator, { exact: false }) : locator);
  save();
}
async function open(page, route, settle = 7000) {
  await page.goto(`${SITE}${route}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.locator('[id^="tv-"] iframe').first().waitFor({ state: "visible", timeout: 30_000 }).catch(() => {});
  await wait(settle);
  await park(page);
}
const tab = (page, name) => page.getByRole("tab", { name, exact: true }).first();

const run = {
  /* the workspace, and a layout jump: Focus chart and back */
  async workspace(page) {
    await open(page, "/");
    await still(page, "i-workspace");
    await boxes(page, "workspace", {
      chart: page.locator('[id^="tv-"] iframe'),
      watchlist: page.getByRole("heading", { name: "Watchlist" }),
      signals: page.getByText("Live signals"),
      activity: page.getByText("Trading activity"),
      pythFooter: page.getByText("publishers"),
      focus: page.getByRole("button", { name: "Focus chart" }),
    });
    const focus = page.getByRole("button", { name: "Focus chart" }).first();
    const fb = await focus.boundingBox();
    await record(page, "i-layout-1x", async ({ mark }) => {
      await glide(page, { x: fb.x - 300, y: fb.y + 200 }, { x: fb.x + fb.width / 2, y: fb.y + fb.height / 2 }, 700, 40);
      mark("focus");
      await page.mouse.click(fb.x + fb.width / 2, fb.y + fb.height / 2);
      await wait(1800);
      await still(page, "i-workspace-focus");
      const back = page.getByRole("button", { name: /Exit focus|Leave focus|Show the workspace|Focus chart/ }).first();
      const bb = await back.boundingBox().catch(() => null);
      if (bb) {
        mark("back");
        await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
      }
      await wait(1600);
    }, { size: { width: 1920, height: 1080 } });
  },

  /* a brief, sourced Ask answer: the panel's own "Brief me on SOL" */
  async ask(page) {
    await open(page, "/");
    const panel = page.locator('[aria-label="Elyra intelligence"]');
    const pb = await panel.boundingBox();
    const clip = { x: Math.floor(pb.x) - 8, y: Math.floor(pb.y) - 8, width: Math.min(1920 - (Math.floor(pb.x) - 8), Math.ceil(pb.width) + 16), height: Math.min(1080 - (Math.floor(pb.y) - 8), Math.ceil(pb.height) + 16) };
    geo.ask = { clip }; save();
    await still(page, "i-ask-before");
    const brief = page.getByRole("button", { name: /Brief me on SOL/ }).first();
    await burst(page, "i-ask-2x", async ({ mark }) => {
      await wait(600);
      mark("send");
      await brief.click();
      const started = Date.now();
      for (;;) {
        await wait(400);
        const done = await page.evaluate(() => {
          const ph = document.querySelector("[data-composer-input]")?.getAttribute("placeholder") ?? "";
          const items = document.querySelectorAll('[aria-label="Conversation"] > li');
          const last = items[items.length - 1];
          const sources = [...(last?.querySelectorAll("p") ?? [])].some((p) => p.textContent?.startsWith("Sources"));
          return sources && /Ask Elyra anything/.test(ph) && !document.querySelector(".stream-caret");
        });
        if (done) { mark("done"); break; }
        if (Date.now() - started > 240_000) throw new Error("the brief did not finish");
      }
      await wait(1500);
    }, { clip });
    await park(page);
    await wait(500);
    await still(page, "i-ask-answer");
    const sources = page.locator('[aria-label="Conversation"] > li').last().locator("p", { hasText: "Sources" });
    geo.ask.sources = await boxOf(sources);
    geo.ask.answer = await page.evaluate(() => {
      const items = document.querySelectorAll('[aria-label="Conversation"] > li');
      const last = items[items.length - 1];
      const ps = [...last.querySelectorAll("p")].filter((p) => !p.closest("details") && (p.textContent ?? "").length > 40);
      return ps.map((p) => ({ text: (p.textContent ?? "").slice(0, 300), ...(() => { const r = p.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })() }));
    });
    geo.ask.pythFooter = await boxOf(page.getByText("publishers"));
    save();
  },

  /* voice: the panel's voice conversation, opened (a fake microphone) */
  async voice(page) {
    await open(page, "/");
    const talk = page.getByRole("button", { name: "Talk to Elyra", exact: true }).first();
    await talk.click();
    await wait(2500);
    await park(page);
    await still(page, "i-voice");
    geo.voice = { panel: await boxOf(page.locator('[aria-label="Elyra intelligence"]')) }; save();
  },

  /* attachments: a chart image staged in the composer, not sent */
  async attach(page) {
    await open(page, "/");
    const input = page.locator('input[type="file"]').first();
    await input.setInputFiles(process.env.ATTACH_FILE);
    await wait(1800);
    await park(page);
    await still(page, "i-attach");
    geo.attach = { composer: await boxOf(page.locator("[data-composer-input]").locator("xpath=ancestor::form[1]")), panel: await boxOf(page.locator('[aria-label="Elyra intelligence"]')) }; save();
  },

  /* Research: the tabs with data, a prediction-market search, a report */
  async research(page) {
    for (const t of ["recap", "sentiment", "arbitrage", "yield", "insiders", "signals", "unlocks", "backtests"]) {
      await open(page, `/research?tab=${t}`, 7500);
      await still(page, `i-research-${t}`);
    }
    await open(page, "/research?tab=prediction", 5000);
    const search = page.getByPlaceholder(/Search prediction markets/i).first();
    if ((await search.count()) > 0) {
      await search.fill("Bitcoin");
      await search.press("Enter");
      await wait(6000);
      await park(page);
      await still(page, "i-research-prediction");
      const first = page.locator('[role="listitem"], li button, li a').filter({ hasText: /Bitcoin|BTC/ }).first();
      if ((await first.count()) > 0) { await first.click().catch(() => {}); await wait(4000); await park(page); await still(page, "i-research-prediction-market"); }
    }
  },

  /* the report: created from the Reports tab's own suggestion, then opened */
  async report(page) {
    await open(page, "/research?tab=reports", 6000);
    const chip = page.getByRole("button", { name: /NVDA latest earnings/ }).first();
    await chip.click();
    await wait(800);
    const go = page.getByRole("button", { name: /^Research$/ }).first();
    if ((await go.count()) > 0) await go.click();
    const started = Date.now();
    for (;;) {
      await wait(5000);
      const text = await page.locator("main").first().innerText().catch(() => "");
      if (/Completed|Verified|Open PDF|scorecard/i.test(text) && !/Generating/i.test(text)) break;
      if (Date.now() - started > 420_000) break;
    }
    await park(page);
    await still(page, "i-report-list");
    const card = page.getByRole("button", { name: /NVIDIA/ }).first();
    if ((await card.count()) > 0) {
      const cb = await card.boundingBox();
      await record(page, "i-report-open-1x", async ({ mark }) => {
        await glide(page, { x: cb.x + 200, y: cb.y + 300 }, { x: cb.x + cb.width / 2, y: cb.y + cb.height / 2 }, 600, 36);
        mark("click");
        await page.mouse.click(cb.x + cb.width / 2, cb.y + cb.height / 2);
        await wait(3500);
      }, { size: { width: 1920, height: 1080 } });
      await park(page);
      await still(page, "i-report");
      const scroller = page.locator("main").first();
      await scroller.evaluate((el) => { const s = [...el.querySelectorAll("*")].find((n) => n.scrollHeight > n.clientHeight + 40 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)); if (s) s.scrollTop += 640; });
      await wait(1200);
      await still(page, "i-report-scorecard");
    }
  },

  /* the finished report opened from its list, then its scorecard */
  async reportopen(page) {
    await open(page, "/research?tab=reports", 6000);
    const view = page.getByRole("button", { name: "View report", exact: true }).first();
    await view.waitFor({ timeout: 30_000 });
    const vb = await view.boundingBox();
    await record(page, "i-report-open-1x", async ({ mark }) => {
      await glide(page, { x: vb.x - 240, y: vb.y + 160 }, { x: vb.x + vb.width / 2, y: vb.y + vb.height / 2 }, 650, 36);
      mark("click");
      await page.mouse.click(vb.x + vb.width / 2, vb.y + vb.height / 2);
      await wait(4500);
    }, { size: { width: 1920, height: 1080 } });
    await park(page); await wait(500);
    await still(page, "i-report");
    geo.report = { text: (await page.locator("main").first().innerText().catch(() => "")).slice(0, 1500) };
    const sc = page.getByText("Earnings scorecard", { exact: true }).first();
    if ((await sc.count()) > 0) {
      await sc.evaluate((el) => el.scrollIntoView({ block: "start" }));
      await page.mouse.wheel(0, -90);
      await wait(1500); await park(page);
      await still(page, "i-report-scorecard");
      geo.report.scorecard = await boxOf(sc.locator("xpath=ancestor::section[1]"));
      geo.report.heading = await boxOf(sc);
    }
    save();
  },

  async markets(page) {
    await open(page, "/markets", 9000); await still(page, "i-markets");
    await open(page, "/stocks", 9000); await still(page, "i-stocks");
    await open(page, "/briefing", 7000); await still(page, "i-briefing");
  },

  /* Scout: a source read and graded, and the source itself */
  async scout(page) {
    await open(page, "/scout?tab=read", 5000);
    const url = process.env.SCOUT_URL;
    const box = page.getByPlaceholder("https://www.youtube.com/watch?v=…").first();
    await box.fill(url);
    await wait(500);
    await still(page, "i-scout-read-ready");
    const read = page.getByRole("button", { name: /^Read/ }).first();
    await record(page, "i-scout-read-1x", async ({ mark }) => {
      mark("read");
      await read.click();
      const started = Date.now();
      for (;;) {
        await wait(1500);
        const text = await page.locator("#scout-panel").innerText().catch(() => "");
        if (/Claims, strongest evidence first|No claim a trader could check/i.test(text)) { mark("result"); break; }
        if (/could not read/i.test(text) || Date.now() - started > 180_000) { mark("failed"); break; }
      }
      await wait(2500);
    }, { size: { width: 1920, height: 1080 } });
    await park(page);
    await still(page, "i-scout-read");
    geo.scout = { claims: await boxOf(page.locator('section[aria-label="Claims"]')), panel: await boxOf(page.locator("#scout-panel")) };
    geo.scout.text = (await page.locator('section[aria-label="Claims"]').innerText().catch(() => "")).slice(0, 1500);
    save();
    await run.scouttabs(page);
  },

  /* Scout's other tabs */
  async scouttabs(page) {
    for (const t of ["polyscan", "autobuys", "baskets"]) {
      try { await open(page, `/scout?tab=${t}`, 7000); await still(page, `i-scout-${t}`); } catch (error) { console.log("tab failed:", t, String(error).slice(0, 200)); }
    }
  },

  /* Scout's first graded claim, scrolled into view: the claim, its quote and its grade */
  async scoutclaims(page) {
    await open(page, "/scout?tab=read", 6000);
    const panel = page.locator("#scout-panel");
    let has = /Claims, strongest evidence first/i.test(await panel.innerText().catch(() => ""));
    if (!has) {
      await page.getByPlaceholder("https://www.youtube.com/watch?v=…").first().fill(process.env.SCOUT_URL);
      await wait(400);
      await page.getByRole("button", { name: /^Read/ }).first().click();
      const started = Date.now();
      while (!has && Date.now() - started < 240_000) { await wait(1500); has = /Claims, strongest evidence first/i.test(await panel.innerText().catch(() => "")); }
    }
    const quote = page.getByText(/On October 9, target slot times fell to 200 milliseconds/).first();
    await quote.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await wait(1500);
    await park(page);
    await still(page, "i-scout-claim");
    const claim = quote.locator("xpath=ancestor::li[1]");
    geo.scoutClaim = { quote: await boxOf(quote), claim: await boxOf(claim), grade: await boxOf(claim.getByText(/^Reported$/i)), text: (await claim.innerText().catch(() => "")).slice(0, 600) }; save();
  },

  /* the source as a reader sees it */
  async source(page) {
    await page.goto(process.env.SCOUT_URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await wait(6000);
    const quote = process.env.SCOUT_QUOTE;
    if (quote) {
      const q = page.getByText(quote.slice(0, 60), { exact: false }).first();
      await q.scrollIntoViewIfNeeded().catch(() => {});
      await wait(1200);
      geo.source = { quote: await boxOf(q) }; save();
    }
    await still(page, "i-scout-source");
  },

  async capital(page) {
    await open(page, "/assets", 8000);
    await still(page, "i-assets");
    const activity = page.getByRole("tab", { name: /Activity/ }).first();
    if ((await activity.count()) > 0) { await activity.click(); await wait(2500); await park(page); await still(page, "i-assets-activity"); }
    await open(page, "/invest", 7000);
    await still(page, "i-invest");
    const first = page.getByRole("link", { name: /Balanced income|Treasury income/ }).first();
    if ((await first.count()) > 0) { await first.click(); await wait(6000); await park(page); await still(page, "i-invest-portfolio"); }
  },

  /* a swap review, never signed: SOL → USDC, a small amount, quoted */
  async swap(page) {
    await open(page, "/assets", 8000);
    const swap = page.getByRole("button", { name: /^Swap$/ }).first();
    await swap.click();
    await wait(2500);
    const amount = page.getByRole("dialog").getByRole("textbox").first();
    await amount.fill("0.05").catch(() => {});
    await wait(6000);
    await park(page);
    await still(page, "i-swap-review");
    geo.swap = { dialog: await boxOf(page.getByRole("dialog")) }; save();
    await page.keyboard.press("Escape");
  },

  /* the swap's quote review, never signed: Get quote, then Escape */
  async swapquote(page) {
    await open(page, "/assets", 8000);
    await page.getByRole("button", { name: /^Swap$/ }).first().click();
    await wait(2500);
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox").first().fill("0.05").catch(() => {});
    await wait(800);
    const quote = dialog.getByRole("button", { name: /Get quote/ }).first();
    const qb = await quote.boundingBox();
    await record(page, "i-swap-quote-1x", async ({ mark }) => {
      await glide(page, { x: qb.x - 160, y: qb.y + 120 }, { x: qb.x + qb.width / 2, y: qb.y + qb.height / 2 }, 600, 36);
      mark("quote");
      await page.mouse.click(qb.x + qb.width / 2, qb.y + qb.height / 2);
      await wait(9000);
    }, { size: { width: 1920, height: 1080 } });
    await park(page);
    await wait(600);
    await still(page, "i-swap-review");
    geo.swap = { dialog: await boxOf(dialog), text: (await dialog.innerText().catch(() => "")).slice(0, 800) }; save();
    await page.keyboard.press("Escape");
  },

  /* the agents page's request queue and activity (audit) */
  async agentsledger(page) {
    await open(page, "/agents", 6000);
    const blur = () => page.evaluate(() => {
      const own = (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("");
      for (const el of document.querySelectorAll("body *")) if (/elyra_ak_/.test(own(el))) el.style.filter = "blur(8px)";
    });
    await blur();
    await still(page, "i-agents");
    const act = page.getByText("Agent activity").first();
    await act.scrollIntoViewIfNeeded().catch(() => {});
    await wait(1500);
    await blur();
    await park(page);
    await still(page, "i-agents-activity");
    geo.agentsActivity = { heading: await boxOf(act), text: (await page.locator("main").first().innerText().catch(() => "")).slice(0, 1500) }; save();
  },

  /* the agents page scrolled to its activity (the audit history) */
  async agentsaudit(page) {
    await open(page, "/agents", 6000);
    await page.mouse.move(280, 640);
    for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 400); await wait(250); }
    await wait(1500);
    await park(page);
    await still(page, "i-agents-audit");
    const act = page.getByText("Agent activity").first();
    const section = act.locator("xpath=ancestor::section[1]");
    geo.agentsAudit = { heading: await boxOf(act), section: await boxOf(section), text: (await section.innerText().catch(() => "")).slice(0, 1200) }; save();
  },

  async referrals(page) {
    await open(page, "/referrals", 6000);
    await page.getByText(/Your referral|Invite|referral code/i).first().waitFor({ timeout: 30_000 }).catch(() => {});
    await wait(5000);
    await park(page);
    await still(page, "i-referrals");
    geo.referrals = { code: await boxOf(page.getByText("getelyra.xyz/r/")), codeLine: await boxOf(page.getByText(/referral code/i)), text: (await page.locator("main").first().innerText().catch(() => "")).slice(0, 800) }; save();
  },

  async strategy(page) {
    await open(page, "/strategies", 6000);
    await still(page, "i-strategy-design");
    const sel = page.locator('section[aria-label="Strategy and rules"] select').nth(1);
    const before = await sel.inputValue().catch(() => null);
    const options = await sel.locator("option").allTextContents().catch(() => []);
    geo.strategy = { before, options: options.slice(0, 12), rules: await boxOf(page.locator('section[aria-label="Strategy and rules"]')) }; save();
    for (const t of ["Library", "AI lab"]) { await tab(page, t).click(); await wait(2000); await park(page); await still(page, `i-strategy-${t === "AI lab" ? "ailab" : "library"}`); }
    await open(page, "/automation", 7000); await still(page, "i-automation");
    await open(page, "/automation/copy", 7000); await still(page, "i-copy");
  },

  /* a fund's charter and limits, written and never launched */
  async funds(page) {
    await open(page, "/funds", 6000);
    await page.getByRole("button", { name: /New fund/ }).first().click();
    await wait(1500);
    await page.getByPlaceholder("Trend book").fill("SOL trend book").catch(() => {});
    await page.getByPlaceholder(/What the fund is for/).fill("Follow multi-day trends in SOL and BTC, long or short. Never more than two positions; cut a loser at its stop rather than averaging down.").catch(() => {});
    await wait(800);
    await park(page);
    await still(page, "i-fund-charter");
    await page.getByRole("button", { name: /Continue to risk limits/ }).click().catch(() => {});
    await wait(1500);
    await park(page);
    await still(page, "i-fund-limits");
    geo.funds = { drawdown: await boxOf(page.getByText("Halt at drawdown")), launch: await boxOf(page.getByRole("button", { name: /Launch on paper/ })) }; save();
  },

  async agents(page) {
    await open(page, "/agents", 6000);
    await still(page, "i-agents");
    const grant = page.getByRole("button", { name: /Grant a mandate/ }).first();
    if ((await grant.count()) > 0) {
      await grant.click();
      await wait(1200);
      const each = page.getByLabel(/Per transaction/).first();
      await each.fill("25").catch(() => {});
      await page.getByLabel(/Per day/).first().fill("100").catch(() => {});
      await page.getByPlaceholder(/Any — or e.g. SOL/).fill("SOL, USDC").catch(() => {});
      await wait(800);
      await park(page);
      await still(page, "i-agents-mandate");
      geo.agents = { form: await boxOf(page.getByText("It may ask to").locator("xpath=ancestor::form[1]")) }; save();
    }
  },

  /* a strategy rule changing: the first number under "Buy when", before and after (never saved) */
  async rule(page) {
    await open(page, "/strategies", 6000);
    const rules = page.locator('section[aria-label="Strategy and rules"]');
    const field = rules.locator('input[type="number"], input[inputmode="numeric"], input[inputmode="decimal"]').first();
    await field.scrollIntoViewIfNeeded().catch(() => {});
    await wait(500);
    await park(page);
    geo.rule = { field: await boxOf(field), rules: await boxOf(rules), before: await field.inputValue().catch(() => null) };
    await still(page, "i-rule-before");
    const next = geo.rule.before === "9" ? "20" : "9"; // a fast EMA crossing the slow one stays a sensible rule
    await field.fill(next);
    await wait(900);
    await park(page);
    geo.rule.after = next;
    geo.rule.words = (await rules.innerText().catch(() => "")).slice(0, 900);
    save();
    await still(page, "i-rule-after");
  },

  /* the designer's own rule, its risk limits, then its backtest run (a simulation; nothing is saved or traded) */
  async designrun(page) {
    await open(page, "/strategies", 6000);
    const rules = page.locator('section[aria-label="Strategy and rules"]');
    const field = rules.locator('input[type="number"], input[inputmode="numeric"], input[inputmode="decimal"]').first();
    if ((await field.inputValue().catch(() => "")) !== "9") { await field.fill("9"); await wait(600); }
    const risk = page.getByRole("heading", { name: "Risk limits" }).first();
    await risk.evaluate((el) => el.closest("section").scrollIntoView({ block: "center" }));
    await wait(1200); await park(page);
    await still(page, "i-design-risk");
    geo.design = { risk: await boxOf(risk.locator("xpath=ancestor::section[1]")), words: (await risk.locator("xpath=ancestor::section[1]").innerText().catch(() => "")).slice(0, 600) };
    const run = page.getByRole("button", { name: /Run backtest/ }).first();
    await run.evaluate((el) => el.scrollIntoView({ block: "start" }));
    await wait(1200); await park(page);
    await still(page, "i-design-run");
    const rb = await run.boundingBox();
    geo.design.run = rb && { x: Math.round(rb.x), y: Math.round(rb.y), w: Math.round(rb.width), h: Math.round(rb.height) };
    await record(page, "i-design-run-1x", async ({ mark }) => {
      await glide(page, { x: rb.x + 160, y: rb.y + 140 }, { x: rb.x + rb.width / 2, y: rb.y + rb.height / 2 }, 600, 36);
      mark("run");
      await page.mouse.click(rb.x + rb.width / 2, rb.y + rb.height / 2);
      const result = page.locator('section[aria-label="Backtest result"]').first();
      await result.waitFor({ state: "visible", timeout: 150_000 }).catch(() => {});
      mark("result");
      await wait(1200);
      await result.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "smooth" })).catch(() => {});
      await wait(2500);
    }, { size: { width: 1920, height: 1080 } });
    await park(page); await wait(400);
    await still(page, "i-design-result");
    const result = page.locator('section[aria-label="Backtest result"]').first();
    geo.design.result = await boxOf(result);
    geo.design.resultText = (await result.innerText().catch(() => "")).slice(0, 900);
    save();
  },

  /* Research's own backtest, run once (historical; nothing trades) */
  async researchbacktest(page) {
    await open(page, "/research?tab=backtests", 6000);
    const run = page.getByRole("button", { name: /Run backtest/ }).first();
    await run.click();
    for (let i = 0; i < 60; i++) { await wait(2000); if (!/Running…/.test(await run.innerText().catch(() => ""))) break; }
    await wait(2500); await park(page);
    await still(page, "i-research-backtest-result");
  },

  /* saved layouts (kept in this browser, not the account): two saved, then a jump between them */
  async layouts(page) {
    await open(page, "/");
    const settings = page.getByRole("button", { name: "Workspace settings" }).first();
    const saveAs = async (name) => {
      await settings.click(); await wait(700);
      await page.getByRole("button", { name: /Save this layout/ }).first().click(); await wait(500);
      await page.getByLabel("Layout name").fill(name); await wait(300);
      await page.keyboard.press("Enter"); await wait(900);
      await page.keyboard.press("Escape"); await wait(500);
    };
    await saveAs("Trading");
    await page.getByRole("button", { name: "Widen Elyra", exact: true }).first().click().catch(() => {});
    await wait(800);
    await saveAs("Research desk");
    await settings.click(); await wait(800); await park(page);
    await still(page, "i-layouts-menu");
    geo.layouts = { menu: await boxOf(page.getByText("Layouts").first().locator("xpath=ancestor::*[@role='dialog' or @role='menu'][1]")) }; save();
    await page.keyboard.press("Escape"); await wait(500);
    await record(page, "i-layouts-1x", async ({ mark }) => {
      for (const name of ["Trading", "Research desk"]) {
        await settings.click(); await wait(650);
        mark(name);
        await page.getByRole("button", { name, exact: true }).first().click().catch(() => {});
        await wait(1500);
      }
    }, { size: { width: 1920, height: 1080 } });
  },

  /* a read-only agent key: its value is blurred in the page before any screenshot, so it never reaches a file */
  async agentkey(page) {
    await open(page, "/agent", 6000);
    const name = page.getByPlaceholder("Claude Code on my laptop").first();
    await name.scrollIntoViewIfNeeded();
    await name.fill("Investor demo agent");
    await wait(400);
    await park(page);
    await still(page, "i-agentkey-new");
    await page.getByRole("button", { name: "Create key", exact: true }).first().click();
    await wait(3000);
    const blurKeys = () => page.evaluate(() => {
      // any element whose own text holds a key (elyra_ak_…), a Bearer header or a key fingerprint
      const own = (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("");
      for (const el of document.querySelectorAll("body *")) {
        const text = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : own(el);
        if (/elyra_ak_|Bearer\s+\S{8,}/.test(text)) el.style.filter = "blur(8px)";
      }
    });
    await blurKeys();
    await wait(400);
    await park(page);
    await still(page, "i-agentkey-connect");
    geo.agentkey = { card: await boxOf(page.getByText("AI agents").first().locator("xpath=ancestor::section[1]")) }; save();
    await page.getByRole("button", { name: "I have saved it" }).first().click().catch(() => {});
    await wait(1500);
    await blurKeys();
    await park(page);
    await still(page, "i-agentkey-list");
  },

  /* the key revoked once filming is done */
  async revoke(page) {
    await open(page, "/agent", 6000);
    const revoke = page.getByRole("button", { name: "Revoke", exact: true }).first();
    if ((await revoke.count()) > 0) {
      await revoke.click(); await wait(700);
      await page.getByRole("button", { name: "Revoke key", exact: true }).first().click(); await wait(2500);
      console.log("revoked");
    } else console.log("no key to revoke");
  },

  async desk(page) {
    await open(page, "/desk", 7000);
    const members = page.getByRole("heading", { name: "The members" }).first();
    await members.scrollIntoViewIfNeeded().catch(() => {});
    await wait(1200);
    await park(page);
    await still(page, "i-desk-members");
    const board = page.getByText("Scoreboard").first();
    await board.scrollIntoViewIfNeeded().catch(() => {});
    await wait(1000);
    await still(page, "i-desk-scoreboard");
  },

  async arena(page) {
    for (const t of ["puzzle", "calls", "trades", "league", "ladder"]) { await open(page, `/arena?tab=${t}`, 6000); await still(page, `i-arena-${t}`); }
  },

  async reach(page, ctx) {
    await open(page, "/events", 6000); await still(page, "i-events");
    await open(page, "/referrals", 6000); await still(page, "i-referrals");
    geo.referrals = { code: await boxOf(page.getByText("getelyra.xyz/r/")), codeLine: await boxOf(page.getByText("Your referral code")) }; save();
    await ctx.addCookies([{ name: "elyra-locale", value: "zh-CN", url: SITE }]);
    await open(page, "/", 9000); await still(page, "i-workspace-zh");
    await ctx.clearCookies({ name: "elyra-locale" });
  },
};

const voice = sections.includes("voice");
const { ctx, page } = await launch(voice ? { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"], permissions: ["microphone"] } : {});
for (const s of sections) {
  console.log("==", s);
  try { await run[s](page, ctx); } catch (error) { console.log("section failed:", s, String(error).slice(0, 300)); }
}
await ctx.close();
