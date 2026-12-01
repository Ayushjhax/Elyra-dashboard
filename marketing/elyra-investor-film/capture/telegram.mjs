// The Telegram Mini App's page, at a phone's width and 3x: outside Telegram it
// shows its own shell and asks to be opened from the bot (no account data).
import { launch, still, wait, SITE } from "./lib.mjs";
const { ctx, page } = await launch({ viewport: { width: 390, height: 844 }, scale: 3 });
await page.goto(`${SITE}/telegram`, { waitUntil: "domcontentloaded", timeout: 60_000 });
await wait(6000);
await still(page, "i-telegram");
await ctx.close();
