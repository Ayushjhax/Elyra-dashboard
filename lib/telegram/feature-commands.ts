import "server-only";

import { UsageLimitError } from "@/lib/agent/quota";
import { getMarketReport, listMarketReports } from "@/lib/analysis/reports";
import { executeTool, type ToolContext } from "@/lib/agent/tools/registry";
import { utcDate } from "@/lib/arena/puzzle";
import { arenaState } from "@/lib/arena/server";
import { listPositions, listRules, liveEnabled, readSettings, tradingNetwork } from "@/lib/autotrade/store";
import { readBriefing } from "@/lib/briefing/server";
import { copyOverview } from "@/lib/copy/store";
import { DeskError, convene, deskState, runDesk } from "@/lib/desk/engine";
import { appUrl } from "@/lib/env";
import { equitiesCatalogue } from "@/lib/equities/server";
import { eventsFeed } from "@/lib/events/server";
import { FILTERS, type EventFilter } from "@/lib/events/types";
import { fundsState } from "@/lib/funds/console";
import { heldUnits } from "@/lib/invest/plan";
import { PositionsUnavailableError, pricedCatalog, readPositions } from "@/lib/invest/server";
import { walletUnits } from "@/lib/invest/wallet";
import { marketsOverview } from "@/lib/markets/server";
import { paperView } from "@/lib/paper/store";
import { rateLimited } from "@/lib/personalized/session";
import { composePortfolio } from "@/lib/portfolio/compose";
import { listBaskets } from "@/lib/poly/baskets";
import { polyScan } from "@/lib/poly/scan";
import { POLY_CATEGORIES, type PolyCategory } from "@/lib/poly/types";
import { railsState } from "@/lib/rails/console";
import { referralStats } from "@/lib/referrals/stats";
import { arbitrageScan } from "@/lib/research/arbitrage";
import { sentimentRead } from "@/lib/research/sentiment";
import { listAutoBuys } from "@/lib/scout/autobuys";
import { ScoutError } from "@/lib/scout/errors";
import { readSource } from "@/lib/scout/read";
import { announcementViews, smartMoneyBoard } from "@/lib/scout/smartMoney";
import type { FlowWindow } from "@/lib/scout/types";
import { generateStrategies, MAX_IDEA } from "@/lib/strategies/generate";
import { LIBRARY, libraryStrategy } from "@/lib/strategies/library";
import { cleanSymbol, listSaved, testDesign } from "@/lib/strategies/server";
import { DESIGN_TIMEFRAMES, type DesignTimeframe } from "@/lib/strategies/spec";
import {
  renderAgents,
  renderArena,
  renderAutomation,
  renderCopy,
  renderFunds,
  renderMacro,
  renderPaper,
  renderReferrals,
  renderSafety,
  renderStocks,
  renderTokenOverview,
} from "@/lib/telegram/account-views";
import { sendMessage } from "@/lib/telegram/api";
import { PRIVATE_FEATURES, featureCommandName } from "@/lib/telegram/feature-catalog";
import {
  esc,
  parseDeskAsk,
  renderArbitrage,
  renderAutoBuys,
  renderBaskets,
  renderBriefing,
  renderDesk,
  renderDeskRun,
  renderEvents,
  renderListings,
  renderPolyScan,
  renderScoutRead,
  renderSentiment,
  renderSmartMoney,
  renderWorld,
  type View,
} from "@/lib/telegram/feature-views";
import { findPortfolio, renderInvestList, renderInvestPortfolio, type InvestInput } from "@/lib/telegram/invest-views";
import { renderLab, renderRecord, renderReport, renderReportList, renderStrategies, renderStrategyTest, renderWhatIf } from "@/lib/telegram/strategy-views";

/* ---------------------------------------------------------------------------
   The website's features, in Telegram.

   Each command calls the SAME server function the website's route calls —
   readBriefing, deskState, smartMoneyBoard, paperView and the rest — and
   renders what it returns (feature-views.ts, account-views.ts). The bot keeps
   no copy of a calculation, so a figure in the chat and a figure on the page
   cannot disagree.

   Two gates, applied before anything is read:

     private  a person's own figures (paper, automation, funds, baskets…) and
              anything that spends their daily AI runs (a Desk session, a
              Scout read) answer only in a direct message — never in a group,
              where someone else could read or spend them. The refusal names
              no figure.
     words    nothing here places, closes or cancels an order, moves capital
              or approves an agent's ask. Each reply that could lead to one
              carries a button to the page, where the person is verified.

   `userId` is resolved by the webhook from `from.id` against telegram_links;
   nothing here takes an identity from message text.
--------------------------------------------------------------------------- */

export interface FeatureInput {
  userId: string;
  chatId: number;
  telegramUserId: number;
  context: ToolContext;
}

export const PRIVATE_ONLY = "That is only available in a private chat with the bot — it reads your own account.";

const toolResult = async (name: string, args: Record<string, unknown>, context: ToolContext) => {
  const outcome = await executeTool(name, args, context);
  return outcome.result as Record<string, unknown>;
};

const failed = (title: string, result: Record<string, unknown>): View => ({ html: `<b>${title}</b>\n\n${esc(String(result.error ?? "Could not be read just now."))}` });

/** "2y", "180d", "1y" → the backtest lengths the Strategies page offers; 1 year otherwise. */
const PERIODS: Readonly<Record<string, number>> = { "90d": 90, "3m": 90, "180d": 180, "6m": 180, "1y": 365, "365d": 365, "2y": 730, "730d": 730, "4y": 1460, "1460d": 1460 };

/** The AI lab's per-minute cap — the same key and number as its website route. */
const LAB_PER_MINUTE = 3;

/** `paper` or `live` anywhere in the words, and the words without it. */
function modeWord(words: string[]): { mode: "paper" | "live" | null; rest: string[] } {
  const index = words.findIndex((word) => /^(paper|live)$/i.test(word));
  if (index === -1) return { mode: null, rest: words };
  return { mode: words[index].toLowerCase() as "paper" | "live", rest: words.filter((_, at) => at !== index) };
}

/** `/whatif <name> sl 5 tp none` → the tool's arguments; the exits as the person typed them, checked by the tool. */
export function parseWhatIf(argument: string): { name: string | null; stopLoss?: string; takeProfit?: string; mode: "paper" | "live" | null } {
  const { mode, rest } = modeWord(argument.trim().split(/\s+/).filter((word) => word !== ""));
  const name: string[] = [];
  let stopLoss: string | undefined;
  let takeProfit: string | undefined;
  for (let index = 0; index < rest.length; index += 1) {
    const word = rest[index].toLowerCase();
    const value = rest[index + 1];
    if (/^(sl|stop|stoploss|stop-loss)$/.test(word) && value !== undefined) {
      stopLoss = value.replace(/%$/, "");
      index += 1;
    } else if (/^(tp|target|takeprofit|take-profit)$/.test(word) && value !== undefined) {
      takeProfit = value.replace(/%$/, "");
      index += 1;
    } else if (/^(nostop|no-stop)$/.test(word)) {
      stopLoss = "none";
    } else if (/^(notp|no-tp|no-target)$/.test(word)) {
      takeProfit = "none";
    } else {
      name.push(rest[index]);
    }
  }
  return { name: name.length === 0 ? null : name.join(" "), stopLoss, takeProfit, mode };
}

/** `/strategies lab SOL 4h buy pullbacks` → the lab's request, or null when it names no market or no idea. */
export function parseLab(words: readonly string[]): { symbol: string; timeframe: DesignTimeframe; idea: string } | null {
  const symbol = cleanSymbol(words[0]);
  if (symbol === null) return null;
  const timeframe = (DESIGN_TIMEFRAMES as readonly string[]).includes(words[1]?.toLowerCase() ?? "") ? (words[1].toLowerCase() as DesignTimeframe) : null;
  const idea = words.slice(timeframe === null ? 1 : 2).join(" ").trim();
  return idea === "" ? null : { symbol, timeframe: timeframe ?? "4h", idea };
}

/** A feature command's reply, or null when the command is not one of these. */
export async function featureCommand(command: string, argument: string, input: FeatureInput): Promise<View | null> {
  const name = featureCommandName(command);
  if (name === null) return null;
  if (PRIVATE_FEATURES.has(name) && input.chatId !== input.telegramUserId) return { html: PRIVATE_ONLY };

  const app = appUrl();
  const now = Date.now();
  const arg = argument.trim();

  switch (name) {
    case "briefing": {
      const day = /^\d{4}-\d{2}-\d{2}$/.test(arg) ? arg : null;
      return renderBriefing(await readBriefing(day, now), app, now);
    }

    case "events": {
      const filter = FILTERS.find((entry) => entry.id === arg.toLowerCase() && entry.id !== "saved") ?? FILTERS[0];
      const page = await eventsFeed(input.userId, { filter: filter.id === "all" ? null : (filter.id as EventFilter), before: null });
      return renderEvents(page, filter.label, app, now);
    }

    case "world":
      return renderWorld(await marketsOverview(now));

    case "stocks":
      return renderStocks(await equitiesCatalogue(), /^[A-Za-z][A-Za-z0-9.]{0,9}$/.test(arg) ? arg : null, app);

    case "sentiment":
      return renderSentiment(await sentimentRead());

    case "macro": {
      const result = await toolResult("macro_snapshot", {}, input.context);
      return typeof result.error === "string" ? failed("Macro", result) : renderMacro(result as unknown as Parameters<typeof renderMacro>[0]);
    }

    case "token": {
      if (arg === "") return { html: "Name a token — for example <code>/token SOL</code>, or a Solana mint address." };
      const result = await toolResult("token_overview", { tokens: [arg] }, input.context);
      if (typeof result.error === "string") return failed("Token", result);
      const first = (result.tokens as unknown[] | undefined)?.[0];
      return first === undefined ? failed("Token", {}) : renderTokenOverview(first as Parameters<typeof renderTokenOverview>[0]);
    }

    case "safety": {
      if (arg === "") return { html: "Give a Solana mint address — or a ticker on Elyra's verified list, like <code>/safety JUP</code>." };
      const result = await toolResult("token_safety", { token: arg }, input.context);
      return typeof result.error === "string" ? failed("Safety check", result) : renderSafety(result as unknown as Parameters<typeof renderSafety>[0]);
    }

    case "arb":
      return renderArbitrage(await arbitrageScan());

    case "smartmoney": {
      const window: FlowWindow = /^1h?$/i.test(arg) ? "1h" : /^24h?$|^1d$/i.test(arg) ? "24h" : "6h";
      return renderSmartMoney(await smartMoneyBoard(window), window === "1h" ? 1 : window === "6h" ? 6 : 24, now);
    }

    case "listings":
      return renderListings(await announcementViews(now), now);

    case "polyscan": {
      const category: PolyCategory = POLY_CATEGORIES.find((id) => id === arg.toLowerCase()) ?? "overall";
      const label = category === "overall" ? "All" : `${category.charAt(0).toUpperCase()}${category.slice(1)}`;
      return renderPolyScan(await polyScan(category), label, app, now);
    }

    case "baskets":
      return renderBaskets(await listBaskets(input.userId), app);

    case "autobuys":
      return renderAutoBuys(await listAutoBuys(input.userId), app, now);

    case "scout": {
      if (arg === "") {
        return {
          html:
            "<b>Scout</b> — send a link to a YouTube video, a post on X or an article:\n<code>/scout https://…</code>\n\n" +
            "Every claim is graded by who said it and how, listings are checked against the exchanges' own feeds, and you see what smart money did. A new link uses one of your daily AI runs; a link anyone read today uses none. Nothing read here triggers an order.",
        };
      }
      const url = arg.split(/\s+/)[0];
      await sendMessage(input.chatId, "Reading, grading the claims and checking smart money… a video takes up to a minute.").catch(() => undefined);
      try {
        return renderScoutRead(await readSource(input.userId, { url }), Date.now());
      } catch (error) {
        if (error instanceof ScoutError || error instanceof UsageLimitError) return { html: `<b>Scout</b>\n\n${esc(error.message)}` };
        throw error;
      }
    }

    case "desk": {
      if (arg === "") return renderDesk(await deskState(input.userId, now), app, now);
      const ask = parseDeskAsk(arg);
      if (ask === null) return { html: "Name a market and a horizon — for example <code>/desk BTC 24h</code>, <code>/desk ETH 4h</code> or <code>/desk SOL 7d worried about the unlock</code>." };
      let id: string;
      try {
        id = await convene(input.userId, { market: ask.market, horizon: ask.horizon, note: ask.note }, now);
      } catch (error) {
        if (error instanceof DeskError || error instanceof UsageLimitError) return { html: `<b>The Desk</b>\n\n${esc(error.message)}` };
        throw error;
      }
      await sendMessage(input.chatId, "The desk is in session: a fact sheet, independent views, an anonymised review, then the vote and the memo. This takes a minute or two.").catch(() => undefined);
      /* The webhook already answered Telegram; this runs after its response, as the website's route runs it after its own. */
      await runDesk(id);
      const state = await deskState(input.userId, Date.now());
      const run = state.runs.find((entry) => entry.id === id);
      return {
        html: run === undefined ? "The desk finished, but its session could not be read back. Open it in Elyra." : `${renderDeskRun(run, Date.now())}\n\n<i>Words only — the desk never trades. ${state.runsLeft} of ${state.runsPerDay} sessions left today.</i>`,
        buttons: [[{ text: "Read the memo in Elyra", url: `${app.replace(/\/$/, "")}/desk` }]],
      };
    }

    case "paper": {
      const [account, positions] = await Promise.all([paperView(input.userId), listPositions(input.userId, 200)]);
      const open = positions.filter((position) => position.mode === "paper" && !position.fund && (position.status === "open" || position.status === "opening"));
      return renderPaper({ account, live: { enabled: liveEnabled(), network: tradingNetwork() }, error: null }, open, app);
    }

    case "automation": {
      try {
        const [settings, rules, positions] = await Promise.all([readSettings(input.userId), listRules(input.userId), listPositions(input.userId, 200)]);
        return renderAutomation({ settings, rules, positions, live: { enabled: liveEnabled(), network: tradingNetwork() } }, app, now);
      } catch {
        return { html: "<b>Automation</b>\n\nAutomation could not be read just now." };
      }
    }

    case "funds":
      return renderFunds(await fundsState(input.userId, now), app);

    case "copy":
      return renderCopy(await copyOverview(input.userId), app);

    case "arena":
      return renderArena(await arenaState(input.userId, now, utcDate(now)), app, now);

    case "referrals":
      return renderReferrals(await referralStats(input.userId), app);

    case "agents":
      return renderAgents(await railsState(input.userId), app, now);

    case "invest": {
      const direct = input.chatId === input.telegramUserId;
      const catalog = await pricedCatalog();
      const investInput: InvestInput = { portfolios: catalog.portfolios, held: null, heldNote: direct ? null : "What you hold in each shows in a private chat with the bot.", pricing: catalog.warning };
      const chosen = arg === "" ? null : findPortfolio(catalog.portfolios, arg);
      if (arg !== "" && chosen === null) {
        return { html: `No portfolio called “${esc(arg)}”. Send <code>/invest</code> for the list — each has its name to send, like <code>/invest ${esc(catalog.portfolios[0]?.id ?? "ai-leaders")}</code>.` };
      }
      if (direct) {
        try {
          /* The page's own two reads: proven fills, held to the wallet's real balance. */
          const [positions, snapshot] = await Promise.all([
            readPositions(input.userId),
            composePortfolio({ userId: input.userId, solanaAddress: input.context.solanaAddress ?? null, sessionWallet: input.context.sessionWallet }).catch(() => null),
          ]);
          investInput.held = heldUnits(positions, walletUnits(snapshot, catalog.portfolios));
        } catch (error) {
          investInput.heldNote = error instanceof PositionsUnavailableError ? error.message : "Your portfolio positions could not be read.";
        }
      }
      return chosen === null ? renderInvestList(investInput, app) : renderInvestPortfolio(chosen, investInput, app);
    }

    case "strategies": {
      const direct = input.chatId === input.telegramUserId;
      const words = arg.split(/\s+/).filter((word) => word !== "");
      if (words.length === 0) return renderStrategies(LIBRARY, direct ? await listSaved(input.userId) : null, app);

      if (/^(lab|ai)$/i.test(words[0])) {
        if (!direct) return { html: PRIVATE_ONLY.replace("it reads your own account", "it uses one of your daily AI runs") };
        const ask = parseLab(words.slice(1));
        if (ask === null) return { html: "Name a market, then the idea — for example <code>/strategies lab SOL 4h buy pullbacks in an uptrend</code>. The timeframe (15m, 1h, 4h or 1d) is optional." };
        if (ask.idea.length > MAX_IDEA) return { html: `Describe the idea in at most ${MAX_IDEA} characters.` };
        if (rateLimited(`strategy-ai:${input.userId}`, LAB_PER_MINUTE)) return { html: "One moment — the last proposals are still fresh. Try again shortly." };
        await sendMessage(input.chatId, "The AI lab is proposing strategies; code checks each and backtests what passes. This takes up to a minute.").catch(() => undefined);
        try {
          return renderLab(await generateStrategies({ userId: input.userId, idea: ask.idea, symbol: ask.symbol, timeframe: ask.timeframe, days: 365 }), ask.idea, app);
        } catch (error) {
          if (error instanceof UsageLimitError) return { html: `<b>AI lab</b>\n\n${esc(error.message)}` };
          console.error("[telegram/strategies lab]", error);
          return { html: "<b>AI lab</b>\n\nElyra's AI could not propose strategies just now." };
        }
      }

      const entry = libraryStrategy(words[0].toLowerCase());
      if (entry === null) return { html: `No library strategy called “${esc(words[0])}”. Send <code>/strategies</code> for the list.` };
      const symbol = cleanSymbol(words[1] ?? "BTC");
      if (symbol === null) return { html: "Name a market after the strategy — for example <code>/strategies golden-cross SOL</code>." };
      const days = PERIODS[(words[2] ?? "").toLowerCase()] ?? 365;
      return renderStrategyTest(entry, await testDesign(entry.design, { symbol, days, now }), app);
    }

    case "record": {
      const { mode, rest } = modeWord(arg.split(/\s+/).filter((word) => word !== ""));
      const result = await toolResult("trading_record", { name: rest.length === 0 ? undefined : rest.join(" "), mode: mode ?? undefined }, input.context);
      return typeof result.error === "string" ? failed("Trading record", result) : renderRecord(result, app);
    }

    case "whatif": {
      const ask = parseWhatIf(arg);
      if (ask.stopLoss === undefined && ask.takeProfit === undefined) {
        return {
          html:
            "<b>What if</b> — replay your closed trades with different exits.\n\n" +
            "<code>/whatif &lt;name&gt; sl none</code> — without the stop-loss\n" +
            "<code>/whatif &lt;name&gt; sl 5 tp 10</code> — a 5% stop and a 10% take-profit\n" +
            "<code>/whatif all tp none paper</code> — let paper winners run\n\n" +
            "The name is a rule, a strategy, an AI fund, “market orders” or “all” — <code>/record</code> lists yours.",
        };
      }
      await sendMessage(input.chatId, "Replaying your trades on Hyperliquid's candles…").catch(() => undefined);
      const result = await toolResult("trading_what_if", { name: ask.name ?? undefined, stopLoss: ask.stopLoss, takeProfit: ask.takeProfit, mode: ask.mode ?? undefined }, input.context);
      return typeof result.error === "string" ? failed("What if", result) : renderWhatIf(result, app);
    }

    case "deepresearch": {
      const reports = await listMarketReports(input.userId, 10);
      const pick = /^\d{1,2}$/.test(arg) ? Number(arg) : null;
      if (pick === null || reports === null) return renderReportList(reports, now, app);
      const line = reports[pick - 1];
      if (line === undefined) return { html: `There is no report ${pick}. Send <code>/deepresearch</code> for the list.` };
      const report = await getMarketReport(input.userId, line.id);
      return report === null ? { html: "That report could not be read just now." } : renderReport(report, now, app);
    }

    default:
      return null;
  }
}
