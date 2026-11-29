import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MarketReport } from "@/lib/analysis/reports";
import type { EquitiesCatalogue } from "@/lib/equities/server";
import type { PricedPortfolio } from "@/lib/invest/types";
import { LIBRARY } from "@/lib/strategies/library";
import type { DesignResult, GenerateResponse } from "@/lib/strategies/types";
import { stockGroupsFor } from "@/lib/telegram/account-views";
import { findPortfolio, renderInvestList, renderInvestPortfolio } from "@/lib/telegram/invest-views";
import { renderLab, renderRecord, renderReport, renderStrategies, renderStrategyTest, renderWhatIf } from "@/lib/telegram/strategy-views";

/* ---------------------------------------------------------------------------
   Intelligent Portfolios, Strategies, the trading record and saved deep
   research in Telegram: what each reply says, that it is markup Telegram
   accepts, and that a group never reads anyone's holdings, record or AI runs.
   The menu, /help and the catalogue are held together by features.test.ts.
--------------------------------------------------------------------------- */

const APP = "https://try.getelyra.xyz";
const NOW = Date.parse("2026-11-29T12:00:00Z");

function onlyTelegramTags(html: string): string[] {
  return [...html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9-]*)[^>]*>/g)].map((match) => match[1].toLowerCase()).filter((tag) => !["b", "i", "u", "s", "code", "pre", "a"].includes(tag));
}

const PORTFOLIO: PricedPortfolio = {
  id: "ai-leaders",
  name: "AI leaders",
  category: "thematic",
  risk: "higher",
  summary: "The companies building and selling the computing behind AI.",
  thesis: ["Chips, and the clouds that put them to work."],
  reviewedOn: "2026-11-09",
  holdings: [
    { symbol: "NVDAON", ticker: "NVDAon", name: "NVIDIA", weightBps: 6000, role: "Accelerated computing", mint: "MintN", decimals: 9, priceUsd: 180, change24hPct: 2 },
    { symbol: "MSFTON", ticker: "MSFTon", name: "Microsoft <Corp>", weightBps: 4000, role: "Cloud & AI software", mint: "MintM", decimals: 9, priceUsd: 500, change24hPct: -1 },
  ],
};
const INCOME: PricedPortfolio = { ...PORTFOLIO, id: "income-treasury", name: "Treasury income", category: "income", risk: "lower" };

describe("Intelligent Portfolios", () => {
  it("lists the catalog in a group without anyone's holdings", () => {
    const view = renderInvestList({ portfolios: [PORTFOLIO, INCOME], held: null, heldNote: "What you hold in each shows in a private chat with the bot.", pricing: null }, APP);
    expect(view.html).toContain("<b>AI leaders</b> · Higher risk");
    expect(view.html).toContain("<code>/invest ai-leaders</code>");
    expect(view.html.indexOf("Income")).toBeLessThan(view.html.indexOf("Thematic"));
    expect(view.html).not.toContain("You hold");
    expect(view.html).toContain("private chat");
    expect(onlyTelegramTags(view.html)).toEqual([]);
  });

  it("shows what a person holds, and the drift, from the page's own arithmetic", () => {
    /* $180 of NVIDIA and $50 of Microsoft: 78% against a 60% target. */
    const held = { "ai-leaders": { NVDAON: 1, MSFTON: 0.1 } };
    const list = renderInvestList({ portfolios: [PORTFOLIO], held, heldNote: null, pricing: null }, APP);
    expect(list.html).toContain("You hold $230.00 · drifted from its targets");

    const view = renderInvestPortfolio(PORTFOLIO, { portfolios: [PORTFOLIO], held, heldNote: null, pricing: null }, APP);
    expect(view.html).toContain("Microsoft &lt;Corp&gt;");
    expect(view.html).toContain("Cloud &amp; AI software");
    expect(view.html).toContain("target 60%");
    expect(view.html).toContain("78.3% of yours · <b>drifted</b>");
    expect(view.html).toContain("not offered to US persons");
    expect(view.buttons).toEqual([[{ text: "Review or rebalance in Elyra", url: `${APP}/invest/ai-leaders` }]]);
    expect(onlyTelegramTags(view.html)).toEqual([]);
  });

  it("offers to buy when nothing is held, and says income arrives in the price", () => {
    const view = renderInvestPortfolio(INCOME, { portfolios: [INCOME], held: {}, heldNote: null, pricing: null }, APP);
    expect(view.html).not.toContain("<b>Yours</b>");
    expect(view.html).toContain("None of these pay income into your wallet");
    expect(view.buttons?.[0][0].text).toBe("Buy in Elyra");
  });

  it("finds a portfolio by id, name or a prefix only one id has", () => {
    expect(findPortfolio([PORTFOLIO, INCOME], "AI leaders")?.id).toBe("ai-leaders");
    expect(findPortfolio([PORTFOLIO, INCOME], "income")?.id).toBe("income-treasury");
    expect(findPortfolio([PORTFOLIO, INCOME], "crypto")).toBeNull();
  });
});

describe("tokenized stocks", () => {
  const token = { issuer: "backed" as const, name: "", chain: "solana" as const, address: "A", ticker: null, priceUsd: 1, swap: null, premiumPct: null };
  const groups = [
    { ticker: "TSLA", name: "Tesla, Inc.", shareUsd: 400, session: "regular", tokens: [{ ...token, symbol: "TSLAx" }] },
    { ticker: "AAPL", name: "Apple Inc.", shareUsd: 230, session: "regular", tokens: [{ ...token, symbol: "AAPLon", issuer: "ondo" as const }] },
  ] as unknown as EquitiesCatalogue["groups"];

  it("finds a share by its ticker, a token's symbol or its company's name", () => {
    expect(stockGroupsFor(groups, "tsla").map((group) => group.ticker)).toEqual(["TSLA"]);
    expect(stockGroupsFor(groups, "TSLAx").map((group) => group.ticker)).toEqual(["TSLA"]);
    expect(stockGroupsFor(groups, "apple").map((group) => group.ticker)).toEqual(["AAPL"]);
    expect(stockGroupsFor(groups, "ap")).toEqual([]);
  });
});

const RESULT: DesignResult = {
  symbol: "SOL",
  timeframe: "1d",
  days: 730,
  startAt: "2024-11-29T12:00:00.000Z",
  endAt: "2026-11-29T12:00:00.000Z",
  metrics: { totalReturnPct: 12.3, benchmarkReturnPct: 40.1, maxDrawdownPct: 18.4, cagrPct: 6, sharpe: 0.8, trades: 7, winRatePct: 42.9, profitFactor: 1.6, exposurePct: 55, averageBarsHeld: 40, totalFees: 21.5 },
  quality: { level: "insufficient_trades", issues: ["Only 7 trades: too few to tell skill from luck."] },
  equity: [],
  initialCapitalUsd: 10_000,
  trades: [],
  warnings: [],
  testedAt: "2026-11-29T12:00:00.000Z",
};

describe("Strategies", () => {
  it("lists the library with a command to test each, and the person's own only when passed", () => {
    const view = renderStrategies(LIBRARY, null, APP);
    for (const entry of LIBRARY) expect(view.html).toContain(`<code>/strategies ${entry.id} BTC</code>`);
    expect(view.html).not.toContain("<b>Yours</b>");
    expect(onlyTelegramTags(view.html)).toEqual([]);
    expect(renderStrategies(LIBRARY, { saved: [], error: null }, APP).html).toContain("None saved yet");
  });

  it("labels a library design's result a backtest, with its rules written by code", () => {
    const entry = LIBRARY[0];
    const view = renderStrategyTest(entry, { ok: true, result: RESULT }, APP);
    expect(view.html).toContain("<b>Backtest</b> · SOL · 1d candles · 2 years");
    expect(view.html).toContain("Return +12.30% · buy and hold +40.10%");
    expect(view.html).toContain("Max drawdown -18.40%");
    expect(view.html).toContain("Buy at the next bar's open when");
    expect(view.html).toContain("too few to tell skill from luck");
    expect(view.html).toContain("not a record");
    expect(onlyTelegramTags(view.html)).toEqual([]);
    expect(renderStrategyTest(entry, { ok: false, error: "No candles for XYZ." }, APP).html).toContain("No candles for XYZ.");
  });

  it("escapes the AI's words and says what code dropped", () => {
    const response: GenerateResponse = { strategies: [{ design: LIBRARY[1].design, aiSummary: "Buys <dips> & sells rips", result: RESULT, error: null }], rejected: 2 };
    const view = renderLab(response, "buy <the> dip", APP);
    expect(view.html).toContain("Buys &lt;dips&gt; &amp; sells rips");
    expect(view.html).toContain("buy &lt;the&gt; dip");
    expect(view.html).toContain("2 proposals broke the rules and were dropped by code.");
    expect(onlyTelegramTags(view.html)).toEqual([]);
  });
});

describe("the trading record", () => {
  it("asks which book rather than guessing", () => {
    const view = renderRecord({ needsChoice: true, asked: "sol", choices: [{ name: "SOL trend", kind: "rule", strategy: "EMA trend", closed: 4, open: 1, coins: ["SOL"] }, { name: "SOL dips", kind: "rule", strategy: null, closed: 2, open: 0, coins: ["SOL"] }] }, APP);
    expect(view.html).toContain("<b>“sol”</b> fits none of these, or more than one equally");
    expect(view.html).toContain("SOL trend <i>(rule · EMA trend)</i> · 4 closed · 1 open · SOL");
  });

  it("shows the book's trades, its derived capital and every note", () => {
    const view = renderRecord(
      {
        book: { name: "SOL trend", kind: "rule", strategy: "EMA trend", coins: ["SOL"], paperTrades: 5, liveTrades: 0 },
        firstTradeAt: "2026-11-01T00:00:00.000Z",
        trades: { closed: 4, open: 1, wins: 3, losses: 1, winRatePct: 75, byExit: { take_profit: 3, stop_loss: 1 }, liquidated: 0 },
        realisedUsd: 42.5,
        capital: { basis: "Derived from the trades in order.", initialUsd: 200, initialDay: "2026-11-01", additions: [{ day: "2026-11-05", amountUsd: 100 }], totalUsd: 300, realisedUsd: 42.5, returnPct: 14.2, peakMarginUsd: 300 },
        openTrades: { count: 1, unrealisedUsd: -3.2 },
        notes: ["2 trades from before leverage was recorded are taken at 1x."],
      },
      APP,
    );
    expect(view.html).toContain("4 closed · 1 open · 3 won · 1 lost (75% won)");
    expect(view.html).toContain("Exits: take-profit 3 · stop-loss 1");
    expect(view.html).toContain("Realised after fees +$42.50");
    expect(view.html).toContain("<b>Capital</b> $300.00 · return +14.2% on it");
    expect(view.html).toContain("then $100.00 added over 1 day");
    expect(view.html).toContain("−$3.20 at Hyperliquid's mid now");
    expect(view.html).toContain("taken at 1x");
    expect(onlyTelegramTags(view.html)).toEqual([]);
  });

  it("carries a what-if's assumptions with its figures", () => {
    const notes = ["Replayed on Hyperliquid's 1h candles from each entry.", "Every later entry is assumed to happen as it did."];
    const view = renderWhatIf(
      {
        book: { name: "all", kind: "all", strategy: null, coins: ["BTC"], paperTrades: 3, liveTrades: 0 },
        scenario: { stopLoss: "no stop-loss", takeProfit: "each trade's own take-profit" },
        candles: { source: "hyperliquid", interval: "1h" },
        summary: { trades: 3, actualBookedUsd: -20, whatIf: { bookedUsd: -60, stillOpenMarkedUsd: 5, totalMarkedToNowUsd: -55 }, differenceUsd: -35, outcomes: { tookProfit: 1, stoppedOut: 0, liquidated: 1, unchanged: 1, stillOpen: 0 }, deepestDrawdownUsd: -80 },
        fundingOverExtraHold: { usd: -1.2, complete: true },
        capitalNeeded: { actualUsd: 300, whatIfUsd: 450 },
        calibration: "Replayed with their own exits, 2 of 2 trades end the same way on these candles.",
        changed: [{ coin: "BTC", side: "long", openedAt: "2026-11-02T00:00:00.000Z", recorded: { exit: "stop_loss", resultUsd: -10 }, replayed: { outcome: "liquidated", resultUsd: -50 } }],
        notes,
      },
      APP,
    );
    expect(view.html).toContain("<b>Difference −$35.00</b>");
    expect(view.html).toContain("Long BTC 2026-11-02: stop-loss −$10.00 → liquidated −$50.00");
    expect(view.html).toContain("an estimate, not in the figures above");
    for (const note of notes) expect(view.html).toContain(note);
    expect(onlyTelegramTags(view.html)).toEqual([]);
  });
});

describe("saved deep research", () => {
  it("cuts a long report at a paragraph, never inside markup", () => {
    const paragraph = `**SOL** ${"holds its range. ".repeat(40)}`;
    const report: MarketReport = { id: "r1", subject: "SOL", createdAt: "2026-11-28T12:00:00Z", written: true, facts: {}, reply: Array.from({ length: 8 }, () => paragraph).join("\n\n") };
    const view = renderReport(report, NOW, APP);
    expect(view.html).toContain("<b>SOL</b> holds its range.");
    expect(view.html).toContain("…the rest is in Elyra.");
    expect(view.html.length).toBeLessThan(4_000);
    expect(onlyTelegramTags(view.html)).toEqual([]);
  });
});

/* ---- dispatch ---- */

const calls = vi.hoisted(() => ({
  executeTool: vi.fn(async () => ({ ok: true, result: { found: false, note: "No automation trades are recorded for this account yet." } })),
  pricedCatalog: vi.fn(),
  readPositions: vi.fn(async () => ({})),
  composePortfolio: vi.fn(async () => null),
  listSaved: vi.fn(async () => ({ saved: [], error: null })),
  testDesign: vi.fn(),
  generateStrategies: vi.fn(),
  listMarketReports: vi.fn(),
  getMarketReport: vi.fn(),
  sendMessage: vi.fn(async () => undefined),
}));

vi.mock("@/lib/agent/tools/registry", () => ({ executeTool: calls.executeTool }));
vi.mock("@/lib/env", () => ({ appUrl: () => APP }));
vi.mock("@/lib/telegram/api", () => ({ sendMessage: calls.sendMessage }));
vi.mock("@/lib/invest/server", () => ({ PositionsUnavailableError: class extends Error {}, pricedCatalog: calls.pricedCatalog, readPositions: calls.readPositions }));
vi.mock("@/lib/portfolio/compose", () => ({ composePortfolio: calls.composePortfolio }));
vi.mock("@/lib/strategies/server", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/strategies/server")>()), listSaved: calls.listSaved, testDesign: calls.testDesign }));
vi.mock("@/lib/strategies/generate", () => ({ MAX_IDEA: 600, generateStrategies: calls.generateStrategies }));
vi.mock("@/lib/analysis/reports", () => ({ listMarketReports: calls.listMarketReports, getMarketReport: calls.getMarketReport }));

const { featureCommand, parseLab, parseWhatIf, PRIVATE_ONLY } = await import("@/lib/telegram/feature-commands");

const DIRECT = { userId: "user-1", chatId: 42, telegramUserId: 42, context: { userId: "user-1", sessionWallet: null, solanaAddress: "Wallet111" } };
const GROUP = { ...DIRECT, chatId: -100123 };

describe("parsing", () => {
  it("reads a what-if's exits wherever they are, and the rest as the book's name", () => {
    expect(parseWhatIf("my sol rule sl none tp 10% paper")).toEqual({ name: "my sol rule", stopLoss: "none", takeProfit: "10", mode: "paper" });
    expect(parseWhatIf("all nostop")).toEqual({ name: "all", stopLoss: "none", takeProfit: undefined, mode: null });
    expect(parseWhatIf("")).toEqual({ name: null, stopLoss: undefined, takeProfit: undefined, mode: null });
  });

  it("reads the lab's market, timeframe and idea", () => {
    expect(parseLab(["sol", "1h", "buy", "dips"])).toEqual({ symbol: "SOL", timeframe: "1h", idea: "buy dips" });
    expect(parseLab(["ETH", "fade", "breakouts"])).toEqual({ symbol: "ETH", timeframe: "4h", idea: "fade breakouts" });
    expect(parseLab(["SOL"])).toBeNull();
    expect(parseLab([])).toBeNull();
  });
});

describe("dispatch", () => {
  beforeEach(() => {
    for (const fn of Object.values(calls)) fn.mockClear();
    calls.pricedCatalog.mockResolvedValue({ portfolios: [PORTFOLIO], pricedAt: "2026-11-29T12:00:00Z", warning: null });
  });

  it("refuses the record, a what-if and saved research in a group before reading anything", async () => {
    for (const command of ["record", "whatif", "deepresearch", "reports", "performance"]) {
      expect(await featureCommand(command, "all sl none", GROUP)).toEqual({ html: PRIVATE_ONLY });
    }
    expect(calls.executeTool).not.toHaveBeenCalled();
    expect(calls.listMarketReports).not.toHaveBeenCalled();
  });

  it("answers the portfolios in a group without reading anyone's holdings", async () => {
    const view = await featureCommand("invest", "", GROUP);
    expect(calls.pricedCatalog).toHaveBeenCalledOnce();
    expect(calls.readPositions).not.toHaveBeenCalled();
    expect(calls.composePortfolio).not.toHaveBeenCalled();
    expect(view?.html).toContain("private chat");
  });

  it("reads proven fills and the wallet in a direct message", async () => {
    calls.readPositions.mockResolvedValueOnce({ "ai-leaders": { NVDAON: 1, MSFTON: 0.1 } });
    const view = await featureCommand("invest", "ai-leaders", DIRECT);
    expect(calls.readPositions).toHaveBeenCalledWith("user-1");
    expect(calls.composePortfolio).toHaveBeenCalledWith({ userId: "user-1", solanaAddress: "Wallet111", sessionWallet: null });
    /* The wallet could not be read (null), so the recorded units stand, as on the page. */
    expect(view?.html).toContain("<b>Yours</b> $230.00");
  });

  it("keeps the AI lab and saved designs out of groups", async () => {
    const lab = await featureCommand("strategies", "lab SOL buy dips", GROUP);
    expect(lab?.html).toContain("daily AI runs");
    expect(calls.generateStrategies).not.toHaveBeenCalled();
    await featureCommand("strategies", "", GROUP);
    expect(calls.listSaved).not.toHaveBeenCalled();
    await featureCommand("strategies", "", DIRECT);
    expect(calls.listSaved).toHaveBeenCalledWith("user-1");
  });

  it("backtests a library design on the market and period asked", async () => {
    calls.testDesign.mockResolvedValueOnce({ ok: true, result: RESULT });
    const view = await featureCommand("strategies", "golden-cross sol 2y", GROUP);
    expect(calls.testDesign).toHaveBeenCalledWith(LIBRARY.find((entry) => entry.id === "golden-cross")?.design, { symbol: "SOL", days: 730, now: expect.any(Number) });
    expect(view?.html).toContain("<b>Backtest</b>");
  });

  it("runs the AI lab in a direct message, once", async () => {
    calls.generateStrategies.mockResolvedValueOnce({ strategies: [], rejected: 0 });
    const view = await featureCommand("strategies", "lab sol 1h buy dips", DIRECT);
    expect(calls.generateStrategies).toHaveBeenCalledWith({ userId: "user-1", idea: "buy dips", symbol: "SOL", timeframe: "1h", days: 365 });
    expect(view?.html).toContain("No proposal passed the checks");
  });

  it("asks what changes before replaying anything", async () => {
    const view = await featureCommand("whatif", "all", DIRECT);
    expect(view?.html).toContain("<code>/whatif &lt;name&gt; sl none</code>");
    expect(calls.executeTool).not.toHaveBeenCalled();
    await featureCommand("whatif", "all sl none live", DIRECT);
    expect(calls.executeTool).toHaveBeenCalledWith("trading_what_if", { name: "all", stopLoss: "none", takeProfit: undefined, mode: "live" }, DIRECT.context);
  });

  it("reads the caller's record through the agent's own tool", async () => {
    const view = await featureCommand("record", "SOL trend paper", DIRECT);
    expect(calls.executeTool).toHaveBeenCalledWith("trading_record", { name: "SOL trend", mode: "paper" }, DIRECT.context);
    expect(view?.html).toContain("No automation trades are recorded");
  });

  it("opens a saved report by its place in the list", async () => {
    calls.listMarketReports.mockResolvedValue([
      { id: "r1", subject: "SOL", createdAt: "2026-11-28T12:00:00Z", written: true },
      { id: "r2", subject: "BTC", createdAt: "2026-11-27T12:00:00Z", written: false },
    ]);
    calls.getMarketReport.mockResolvedValueOnce({ id: "r2", subject: "BTC", createdAt: "2026-11-27T12:00:00Z", written: false, facts: {}, reply: null });
    expect((await featureCommand("deepresearch", "", DIRECT))?.html).toContain("2. <b>BTC</b>");
    const view = await featureCommand("deepresearch", "2", DIRECT);
    expect(calls.getMarketReport).toHaveBeenCalledWith("user-1", "r2");
    expect(view?.html).toContain("no written report was attached");
    expect((await featureCommand("deepresearch", "9", DIRECT))?.html).toContain("There is no report 9");
  });
});
