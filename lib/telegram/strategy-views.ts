import { markdownToTelegramHtml } from "@/lib/agent/format/telegram";
import type { MarketReport, MarketReportLine } from "@/lib/analysis/reports";
import type { LibraryStrategy } from "@/lib/strategies/library";
import { describeDesign, type StrategyDesign } from "@/lib/strategies/spec";
import type { DesignResult, GenerateResponse, SavedDesign } from "@/lib/strategies/types";
import { ago, esc, openIn, signedPct, signedUsd, usd, type View } from "@/lib/telegram/feature-views";

/* ---------------------------------------------------------------------------
   Strategies, the person's trading record, and saved deep research, in
   Telegram.

   Strategies: Elyra's library answers anywhere; a library design is
   backtested by `testDesign`, the page's own route, on Binance spot candles.
   A design's rules are written by code (`describeDesign`), never by a model,
   and every result is labelled a backtest. The AI lab and the saved designs
   are private: one spends a daily AI run, the other is the person's own.

   The record and the what-if are the agent's own read-only tools
   (`trading_record`, `trading_what_if`), so a command and a question about
   the same book cannot disagree. A what-if's assumptions travel with it —
   every note the tool returns is shown.

   Nothing here creates, saves or trades. Pure.
--------------------------------------------------------------------------- */

const SOURCE_WORD = { designer: "your design", library: "from the library", ai: "from the AI lab" } as const;
const MAX_SAVED_SHOWN = 10;
/** Room for the report's text in one message, leaving the header and the notes theirs. */
const REPORT_CHARS = 3_200;

const join = (parts: ReadonlyArray<string | null>) => parts.filter((part): part is string => part !== null).join("\n\n");

function daysWord(days: number): string {
  if (days % 365 === 0) return `${days / 365} year${days === 365 ? "" : "s"}`;
  return `${days} days`;
}

/** `/strategies` — Elyra's library, and in a private chat the person's saved designs. */
export function renderStrategies(library: readonly LibraryStrategy[], saved: { saved: readonly SavedDesign[]; error: string | null } | null, appUrl: string): View {
  const rows = library.map((entry) => `<b>${esc(entry.design.name)}</b> · ${esc(entry.style)} · ${esc(entry.design.timeframe)}\n${esc(entry.idea)}\n<code>/strategies ${esc(entry.id)} BTC</code>`);
  let mine: string | null = null;
  if (saved !== null) {
    if (saved.error !== null) mine = `<b>Yours</b>\n${esc(saved.error)}`;
    else if (saved.saved.length === 0) mine = "<b>Yours</b>\nNone saved yet. Design one, or save one from the library or the AI lab, in Elyra.";
    else {
      const lines = saved.saved.slice(0, MAX_SAVED_SHOWN).map((entry) => {
        const tested = entry.result === null ? "not tested yet" : `last test ${esc(entry.result.symbol)} over ${daysWord(entry.result.days)}: ${signedPct(entry.result.metrics.totalReturnPct)}`;
        return `<b>${esc(entry.design.name)}</b> · ${SOURCE_WORD[entry.source]} · ${esc(entry.design.timeframe)} · ${tested}`;
      });
      if (saved.saved.length > MAX_SAVED_SHOWN) lines.push(`<i>…and ${saved.saved.length - MAX_SAVED_SHOWN} more in Elyra.</i>`);
      mine = `<b>Yours</b>\n${lines.join("\n")}`;
    }
  }
  return {
    html: join([
      "<b>Strategies</b> — trading rules, each backtested on real history",
      `<b>Elyra's library</b>\n\n${rows.join("\n\n")}`,
      mine,
      "Backtest one: <code>/strategies golden-cross SOL 2y</code>\n" +
        "Ask the AI lab (private chat, one daily AI run): <code>/strategies lab SOL 4h buy pullbacks in an uptrend</code>",
      "<i>A backtest is a simulation on past prices, not a record. Nothing here trades: a strategy becomes a paper rule only when you add it in Elyra.</i>",
    ]),
    buttons: openIn(appUrl, "/strategies"),
  };
}

function rulesOf(design: StrategyDesign): string {
  const words = describeDesign(design);
  return `${esc(words.entry)}\n${esc(words.exit)}`;
}

function resultLines(result: DesignResult): string {
  const m = result.metrics;
  const lines = [
    `Return ${signedPct(m.totalReturnPct)}${m.benchmarkReturnPct === null ? "" : ` · buy and hold ${signedPct(m.benchmarkReturnPct)}`}${m.cagrPct === null ? "" : ` · ${signedPct(m.cagrPct)} a year`}`,
    `Max drawdown ${signedPct(-Math.abs(m.maxDrawdownPct))} · ${m.trades} trade${m.trades === 1 ? "" : "s"}${m.winRatePct === null ? "" : ` · ${m.winRatePct.toFixed(1)}% won`}${m.profitFactor === null ? "" : ` · profit factor ${m.profitFactor.toFixed(2)}`}`,
    `${m.sharpe === null ? "" : `Sharpe ${m.sharpe.toFixed(2)} · `}in the market ${m.exposurePct.toFixed(0)}% of the time · fees ${usd(m.totalFees)} on ${usd(result.initialCapitalUsd, 0)}`,
  ];
  const caveats = [...result.quality.issues, ...result.warnings];
  return [
    `<b>Backtest</b> · ${esc(result.symbol)} · ${esc(result.timeframe)} candles · ${daysWord(result.days)} to ${esc(result.endAt.slice(0, 10))}`,
    lines.join("\n"),
    caveats.length === 0 ? null : caveats.map((line) => `<i>${esc(line)}</i>`).join("\n"),
  ]
    .filter((part): part is string => part !== null)
    .join("\n");
}

/** `/strategies <id> [SYMBOL] [period]` — one library design, backtested. */
export function renderStrategyTest(entry: LibraryStrategy, outcome: { ok: true; result: DesignResult } | { ok: false; error: string }, appUrl: string): View {
  return {
    html: join([
      `<b>${esc(entry.design.name)}</b> · ${esc(entry.style)}`,
      esc(entry.idea),
      `<b>Rules</b>\n${rulesOf(entry.design)}`,
      outcome.ok ? resultLines(outcome.result) : `<b>Backtest</b>\n${esc(outcome.error)}`,
      `<b>Watch out</b>\n${esc(entry.watchOut)}`,
      "<i>Binance spot candles, with the backtest engine's costs. A simulation on past prices — not a record, and not a forecast.</i>",
    ]),
    buttons: openIn(appUrl, "/strategies", "Test or add it in Elyra"),
  };
}

/** `/strategies lab …` — the AI lab's proposals, each validated and backtested by code. */
export function renderLab(response: GenerateResponse, idea: string, appUrl: string): View {
  const rows = response.strategies.map((proposal, index) =>
    join([
      `<b>${index + 1}. ${esc(proposal.design.name)}</b> · ${esc(proposal.design.timeframe)}`,
      proposal.aiSummary === null ? null : esc(proposal.aiSummary),
      rulesOf(proposal.design),
      proposal.result !== null ? resultLines(proposal.result) : proposal.error === null ? null : `<i>${esc(proposal.error)}</i>`,
    ]),
  );
  return {
    html: join([
      `<b>AI lab</b> — “${esc(idea)}”`,
      rows.length === 0 ? "No proposal passed the checks this time. Try describing the idea differently." : rows.join("\n\n"),
      response.rejected > 0 ? `<i>${response.rejected} proposal${response.rejected === 1 ? " broke" : "s broke"} the rules and ${response.rejected === 1 ? "was" : "were"} dropped by code.</i>` : null,
      "<i>The rules are written from each design by code; the AI's words are kept only where they match its numbers. Backtests, not records. Nothing is saved or traded until you choose one in Elyra.</i>",
    ]),
    buttons: openIn(appUrl, "/strategies", "Save one in Elyra"),
  };
}

/* ---------------------------------------------------------------------------
   The trading record — `trading_record`'s result
--------------------------------------------------------------------------- */

interface BookChoice {
  name: string;
  kind: string;
  strategy: string | null;
  closed: number;
  open: number;
  coins: string[];
}

interface BookHeader {
  name: string;
  kind: string;
  strategy: string | null;
  coins: string[];
  paperTrades: number;
  liveTrades: number;
}

const KIND_WORD: Record<string, string> = { rule: "rule", strategy: "strategy", fund: "AI fund", market_orders: "market orders", limit_orders: "limit orders", agent: "agent", other: "other", all: "every book" };
const EXIT_WORD: Record<string, string> = {
  take_profit: "take-profit",
  stop_loss: "stop-loss",
  liquidated: "liquidated",
  closed_by_hand: "closed by hand",
  closed_by_manager: "closed by the fund's manager",
  closed_by_owner: "closed by you",
  closed_outside_elyra: "closed outside Elyra",
  leader_closed: "leader closed",
  halted: "fund halted",
  wind_down: "fund wound down",
  unknown: "unrecorded",
};
const exitWord = (reason: string) => EXIT_WORD[reason] ?? reason.replace(/_/g, " ");

const bookTitle = (book: { name: string; kind: string; strategy: string | null }) =>
  `${esc(book.name)} <i>(${esc(KIND_WORD[book.kind] ?? book.kind)}${book.strategy === null || book.strategy === book.name ? "" : ` · ${esc(book.strategy)}`})</i>`;

/** The choices a name left open, or the books on the account. */
function renderChoices(result: Record<string, unknown>, command: "record" | "whatif"): View {
  const choices = (result.choices as BookChoice[] | undefined) ?? [];
  const lines = choices.map((choice) => `${bookTitle(choice)} · ${choice.closed} closed · ${choice.open} open${choice.coins.length === 0 ? "" : ` · ${esc(choice.coins.join(", "))}`}`);
  const asked = typeof result.asked === "string" ? result.asked : null;
  const example = command === "record" ? "<code>/record all</code> or <code>/record &lt;name&gt;</code>" : "<code>/whatif &lt;name&gt; sl none</code>";
  return {
    html: join([
      asked === null ? "<b>Your books</b> — which one?" : `<b>“${esc(asked)}”</b> fits none of these, or more than one equally:`,
      lines.join("\n"),
      `Send ${example}, with the name as it is written here.`,
    ]),
  };
}

export function renderRecord(result: Record<string, unknown>, appUrl: string): View {
  if (result.needsChoice === true) return renderChoices(result, "record");
  if (result.found === false) return { html: `<b>Trading record</b>\n\n${esc(String(result.note ?? "Nothing is recorded yet."))}`, buttons: openIn(appUrl, "/automation") };
  const book = result.book as BookHeader;
  const trades = result.trades as { closed: number; open: number; wins: number; losses: number; winRatePct: number | null; byExit: Record<string, number> };
  const capital = result.capital as { basis: string; initialUsd: number; initialDay: string | null; additions: Array<{ day: string; amountUsd: number }>; withdrawals?: Array<{ day: string; amountUsd: number }>; totalUsd: number; returnPct: number | null; peakMarginUsd?: number };
  const open = result.openTrades as { count: number; unrealisedUsd: number | null };
  const exits = Object.entries(trades.byExit)
    .sort((a, b) => b[1] - a[1])
    .map(([reason, count]) => `${exitWord(reason)} ${count}`);
  const additions = capital.additions.reduce((sum, step) => sum + step.amountUsd, 0);
  const notes = ((result.notes as string[] | undefined) ?? []).map((note) => `<i>${esc(note)}</i>`);

  return {
    html: join([
      `<b>Record</b> — ${bookTitle(book)}`,
      `${book.coins.length === 0 ? "" : `${esc(book.coins.join(", "))} · `}${book.paperTrades} paper · ${book.liveTrades} live${typeof result.firstTradeAt === "string" ? ` · since ${esc(result.firstTradeAt.slice(0, 10))}` : ""}`,
      [
        `${trades.closed} closed · ${trades.open} open · ${trades.wins} won · ${trades.losses} lost${trades.winRatePct === null ? "" : ` (${trades.winRatePct}% won)`}`,
        exits.length === 0 ? null : `Exits: ${exits.join(" · ")}`,
        `Realised after fees ${signedUsd(result.realisedUsd as number)}`,
      ]
        .filter((line): line is string => line !== null)
        .join("\n"),
      [
        `<b>Capital</b> ${usd(capital.totalUsd)}${capital.returnPct === null ? "" : ` · return ${signedPct(capital.returnPct, 1)} on it`}`,
        `Initial ${usd(capital.initialUsd)}${capital.initialDay === null ? "" : ` on ${esc(capital.initialDay)}`}${capital.additions.length === 0 ? "" : ` · then ${usd(additions)} added over ${capital.additions.length} day${capital.additions.length === 1 ? "" : "s"}`}`,
        capital.withdrawals !== undefined && capital.withdrawals.length > 0 ? `Withdrawn ${usd(capital.withdrawals.reduce((sum, step) => sum + step.amountUsd, 0))}` : null,
        `<i>${esc(capital.basis)}</i>`,
      ]
        .filter((line): line is string => line !== null)
        .join("\n"),
      open.count === 0 ? null : `<b>Open</b> ${open.count} · ${open.unrealisedUsd === null ? "not marked (testnet, or no price)" : `${signedUsd(open.unrealisedUsd)} at Hyperliquid's mid now`}`,
      notes.length === 0 ? null : notes.join("\n"),
      "Try a different exit on the same trades: <code>/whatif &lt;name&gt; sl none</code>",
    ]),
    buttons: openIn(appUrl, "/automation"),
  };
}

/* ---------------------------------------------------------------------------
   What if — `trading_what_if`'s result, assumptions included
--------------------------------------------------------------------------- */

interface ChangedTrade {
  coin: string;
  side: string;
  openedAt: string | null;
  recorded: { exit: string | null; resultUsd: number };
  replayed: { outcome: string; resultUsd: number };
}

const OUTCOME_WORD: Record<string, string> = { take_profit: "took profit", stop_loss: "stopped out", liquidated: "liquidated", as_recorded: "as recorded", still_open: "still open" };

export function renderWhatIf(result: Record<string, unknown>, appUrl: string): View {
  if (result.needsChoice === true) return renderChoices(result, "whatif");
  if (result.found === false) return { html: `<b>What if</b>\n\n${esc(String(result.note ?? "Nothing is recorded yet."))}` };
  const notes = ((result.notes as string[] | undefined) ?? []).map((note) => `<i>${esc(note)}</i>`);
  const book = result.book as BookHeader | undefined;
  if (result.summary === undefined) {
    return { html: join([`<b>What if</b>${book === undefined ? "" : ` — ${bookTitle(book)}`}`, esc(String(result.note ?? "Nothing could be replayed.")), notes.length === 0 ? null : notes.join("\n")]) };
  }
  const scenario = result.scenario as { stopLoss: string; takeProfit: string };
  const candles = result.candles as { interval: string };
  const summary = result.summary as {
    trades: number;
    actualBookedUsd: number;
    whatIf: { bookedUsd: number; stillOpenMarkedUsd: number; totalMarkedToNowUsd: number };
    differenceUsd: number;
    outcomes: { tookProfit: number; stoppedOut: number; liquidated: number; unchanged: number; stillOpen: number };
    deepestDrawdownUsd: number;
  };
  const funding = result.fundingOverExtraHold as { usd: number; complete: boolean };
  const capitalNeeded = result.capitalNeeded as { actualUsd: number; whatIfUsd: number };
  const changed = ((result.changed as ChangedTrade[] | undefined) ?? []).slice(0, 5).map(
    (trade) =>
      `${esc(trade.side === "long" ? "Long" : "Short")} ${esc(trade.coin)}${trade.openedAt === null ? "" : ` ${esc(trade.openedAt.slice(0, 10))}`}: ` +
      `${esc(trade.recorded.exit === null ? "recorded" : exitWord(trade.recorded.exit))} ${signedUsd(trade.recorded.resultUsd)} → ${esc(OUTCOME_WORD[trade.replayed.outcome] ?? trade.replayed.outcome)} ${signedUsd(trade.replayed.resultUsd)}`,
  );
  const o = summary.outcomes;

  return {
    html: join([
      `<b>What if</b> — ${book === undefined ? "" : bookTitle(book)}`,
      `Stop-loss: ${esc(scenario.stopLoss)} · take-profit: ${esc(scenario.takeProfit)}\n${summary.trades} closed trade${summary.trades === 1 ? "" : "s"} replayed on Hyperliquid's ${esc(candles.interval)} candles`,
      [
        `As recorded ${signedUsd(summary.actualBookedUsd)}`,
        `What if ${signedUsd(summary.whatIf.totalMarkedToNowUsd)} (booked ${signedUsd(summary.whatIf.bookedUsd)}, still open marked to now ${signedUsd(summary.whatIf.stillOpenMarkedUsd)})`,
        `<b>Difference ${signedUsd(summary.differenceUsd)}</b>`,
      ].join("\n"),
      [
        `Took profit ${o.tookProfit} · stopped out ${o.stoppedOut} · liquidated ${o.liquidated} · unchanged ${o.unchanged} · still open ${o.stillOpen}`,
        `Deepest a held trade sat ${signedUsd(summary.deepestDrawdownUsd)}`,
        `Capital needed ${usd(capitalNeeded.actualUsd)} as recorded → ${usd(capitalNeeded.whatIfUsd)}`,
        `Funding over the extra time held ${signedUsd(funding.usd)} — an estimate${funding.complete ? "" : ", from incomplete history"}, not in the figures above`,
      ].join("\n"),
      changed.length === 0 ? null : `<b>Biggest changes</b>\n${changed.join("\n")}`,
      typeof result.calibration === "string" ? `<i>${esc(result.calibration)}</i>` : null,
      notes.length === 0 ? null : `<b>Assumptions</b>\n${notes.join("\n")}`,
    ]),
    buttons: openIn(appUrl, "/automation"),
  };
}

/* ---------------------------------------------------------------------------
   Saved deep research (0033)
--------------------------------------------------------------------------- */

export function renderReportList(reports: readonly MarketReportLine[] | null, now: number, appUrl: string): View {
  if (reports === null) return { html: "<b>Deep research</b>\n\nYour saved research could not be read just now." };
  if (reports.length === 0) {
    return {
      html: "<b>Deep research</b>\n\nNothing saved yet. Ask Elyra for deep research on a market in Elyra's chat — the facts it gathers are saved here to come back to.",
      buttons: openIn(appUrl, "/"),
    };
  }
  const lines = reports.map((report, index) => `${index + 1}. <b>${esc(report.subject)}</b> · ${ago(report.createdAt, now)}${report.written ? "" : " · facts only"}`);
  return {
    html: join(["<b>Deep research</b> — what you saved", lines.join("\n"), "Read one: <code>/deepresearch 1</code>"]),
    buttons: openIn(appUrl, "/"),
  };
}

/** The report's own words — cut at a paragraph so no markup is ever split — and the rest left to the page. */
export function renderReport(report: MarketReport, now: number, appUrl: string): View {
  const header = `<b>${esc(report.subject)}</b> · deep research · ${ago(report.createdAt, now)}`;
  if (report.reply === null) {
    return { html: join([header, "The facts were gathered and saved, but no written report was attached to them. Open it in Elyra to ask again."]), buttons: openIn(appUrl, "/") };
  }
  let text = "";
  let cut = false;
  for (const paragraph of report.reply.split(/\n{2,}/)) {
    const next = text.length === 0 ? paragraph : `${text}\n\n${paragraph}`;
    if (next.length > REPORT_CHARS) {
      cut = true;
      break;
    }
    text = next;
  }
  if (text.length === 0) {
    text = report.reply.slice(0, REPORT_CHARS).replace(/\s+\S*$/, "");
    cut = true;
  }
  return {
    html: join([header, markdownToTelegramHtml(text), cut ? "<i>…the rest is in Elyra.</i>" : null, "<i>Saved as it was read then. Prices have moved since.</i>"]),
    buttons: openIn(appUrl, "/"),
  };
}
