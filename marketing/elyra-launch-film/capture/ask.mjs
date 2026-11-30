// Ask Elyra on the demo account, on the live website:
//   - the panel widened with its own control, the workspace as a 2x still;
//   - the question typed, one key a frame (2x sequence of the panel);
//   - sent: the team at work and the answer streaming, as a 1x screencast of
//     the whole workspace and a 2x burst of the panel at the same time;
//   - the finished answer as 2x stills, with the position of every line and
//     of the sources line, and the reply's text.
// Nothing here trades: Elyra's agent has no tool that places an order.
//
//   PROFILE=<signed-in profile> OUT=<dir> FRAMES=<scratch> node capture/ask.mjs
import fs from "node:fs";
import path from "node:path";
import { launch, sequence, burst, record, still, wait, park, SITE, OUT } from "./lib.mjs";

export const QUESTION =
  "What changed for SOL today? Give me three bullets with sources and one chart level worth watching, if the data supports it.";

const { ctx, page } = await launch();
await page.goto(`${SITE}/`, { waitUntil: "domcontentloaded" });
await page.locator('[id^="tv-"] iframe').first().waitFor({ state: "visible", timeout: 45_000 });
await wait(9000);

const input = page.locator("[data-composer-input]");
const placeholder = await input.getAttribute("placeholder");
if (!/Ask Elyra anything/.test(placeholder ?? "")) throw new Error(`Not signed in (composer says "${placeholder}")`);

const widen = page.getByRole("button", { name: "Widen Elyra", exact: true });
if ((await widen.count()) > 0) {
  await widen.click();
  await wait(900);
}
await park(page);
await still(page, "w02-workspace");

const panelBox = await page.locator('[aria-label="Elyra intelligence"]').boundingBox();
const clip = {
  x: Math.max(0, Math.floor(panelBox.x) - 8),
  y: Math.max(0, Math.floor(panelBox.y) - 8),
  width: Math.min(1920 - Math.max(0, Math.floor(panelBox.x) - 8), Math.ceil(panelBox.width) + 16),
  height: Math.min(1080 - Math.max(0, Math.floor(panelBox.y) - 8), Math.ceil(panelBox.height) + 16),
};

// The question, one key a frame, with a short hold either side.
await input.click();
await wait(400);
const LEAD = 12, TAIL = 24;
await sequence(page, "w02-type-2x", LEAD + QUESTION.length + TAIL, async (i) => {
  const k = i - LEAD;
  if (k >= 0 && k < QUESTION.length) await page.keyboard.type(QUESTION[k]);
}, { clip, settle: 18 });
await still(page, "w02-typed");

// Send, and follow the answer to its end.
const state = () =>
  page.evaluate(() => {
    const items = document.querySelectorAll('[aria-label="Conversation"] > li');
    const last = items[items.length - 1];
    const reply = last?.querySelector("p.whitespace-pre-wrap");
    return {
      placeholder: document.querySelector("[data-composer-input]")?.getAttribute("placeholder") ?? "",
      streaming: document.querySelector(".stream-caret") !== null,
      text: reply?.textContent ?? "",
      sources: [...(last?.querySelectorAll("p") ?? [])].some((p) => p.textContent?.startsWith("Sources")),
    };
  });

let firstText = null;
await record(page, "w02-ask-1x", async ({ mark }) => {
  await burst(page, "w02-answer-2x", async ({ mark: m2 }) => {
    await wait(500);
    mark("send"); m2("send");
    await page.keyboard.press("Enter");
    const started = Date.now();
    for (;;) {
      await wait(250);
      const s = await state();
      if (firstText === null && s.text.length > 0) { firstText = (Date.now() - started) / 1000; mark("first-text"); m2("first-text"); }
      if (s.text.length > 0 && !s.streaming && /Ask Elyra anything/.test(s.placeholder)) { mark("done"); m2("done"); break; }
      if (Date.now() - started > 240_000) throw new Error("the answer did not finish in four minutes");
    }
    await wait(1800);
  }, { clip });
}, { size: { width: 1920, height: 1080 }, lead: 800, tail: 600 });

await park(page);
await wait(600);
await still(page, "w02-answer");
await still(page, "w02-answer-panel", { clip });

// Where every line of the answer sits, so the edit can enlarge one exactly.
const answer = await page.evaluate(() => {
  const toJSON = (r) => ({ x: r.x, y: r.y, w: r.width, h: r.height });
  const items = [...document.querySelectorAll('[aria-label="Conversation"] > li')];
  const last = items[items.length - 1];
  const question = items[items.length - 2];
  const reply = last.querySelector("p.whitespace-pre-wrap");
  const node = reply.firstChild;
  const text = reply.textContent ?? "";
  const lineRects = (start, end) => {
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    const rows = [];
    for (const r of range.getClientRects()) {
      const row = rows.find((q) => Math.abs(q.y - r.y) < 3);
      if (row) { const x1 = Math.max(row.x + row.w, r.x + r.width); row.x = Math.min(row.x, r.x); row.w = x1 - row.x; row.h = Math.max(row.h, r.height); }
      else rows.push(toJSON(r));
    }
    return rows;
  };
  let offset = 0;
  const paragraphs = text.split("\n").map((p) => {
    const start = offset;
    offset += p.length + 1;
    return { text: p, start, rows: p.trim().length > 0 ? lineRects(start, start + p.length) : [] };
  });
  const sources = [...last.querySelectorAll("p")].find((p) => p.textContent?.startsWith("Sources"));
  return {
    text,
    paragraphs,
    sources: sources ? { text: sources.textContent, rect: toJSON(sources.getBoundingClientRect()) } : null,
    bubble: toJSON(last.getBoundingClientRect()),
    question: question ? toJSON(question.getBoundingClientRect()) : null,
    panel: toJSON(document.querySelector('[aria-label="Elyra intelligence"]').getBoundingClientRect()),
    chart: toJSON(document.querySelector('[id^="tv-"] iframe').getBoundingClientRect()),
    at: new Date().toISOString(),
  };
});
fs.writeFileSync(path.join(OUT, "w02-answer.json"), JSON.stringify({ question: QUESTION, clip, firstTextSeconds: firstText, ...answer }, null, 2));
console.log("answer:\n" + answer.text + "\n" + (answer.sources?.text ?? "(no sources line)"));
await ctx.close();
