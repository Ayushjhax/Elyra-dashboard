import { PRICE_SOURCE_NAME } from "@/lib/market/priceSource";
import type { TokenOverview, MacroRow } from "@/lib/analysis/server";
import type { SafetyReport } from "@/lib/analysis/score";
import type { ArenaResponse } from "@/lib/arena/types";
import type { PositionView, SettingsView } from "@/lib/autotrade/store";
import type { RuleView } from "@/lib/autotrade/types";
import type { CopyResponse } from "@/lib/copy/types";
import type { EquitiesCatalogue } from "@/lib/equities/server";
import { formatPriceUsd } from "@/lib/format";
import type { FundsResponse } from "@/lib/funds/types";
import type { PaperResponse } from "@/lib/paper/types";
import type { RailsResponse } from "@/lib/rails/types";
import type { ReferralStats } from "@/lib/referrals/types";
import { ago, compact, esc, openIn, signedPct, signedUsd, until, usd, type View } from "@/lib/telegram/feature-views";

/* ---------------------------------------------------------------------------
   Telegram's rendering of the account features and the analysis tools.

   Same contract as feature-views.ts: each takes what the website's own server
   function returned and writes it as Telegram HTML, computing nothing the
   page does not show. These are private figures, so the commands that call
   them refuse outside a direct message (lib/telegram/feature-commands.ts).

   Nothing here offers to trade. A position closes, a rule switches on and a
   fund moves capital on the website, where the person is verified; the chat
   only reads. Pure.
--------------------------------------------------------------------------- */

const sideWord = (side: "long" | "short") => (side === "long" ? "Long" : "Short");

/* ---------------------------------------------------------------------------
   Paper account — the balance is never stored, it is derived (lib/paper)
--------------------------------------------------------------------------- */

export function renderPaper(response: PaperResponse, open: readonly PositionView[], appUrl: string): View {
  if (response.error !== null) return { html: `<b>Paper account</b>\n\n${esc(response.error)}` };
  const account = response.account;
  if (account === null) {
    return { html: "<b>Paper account</b>\n\nYou have not claimed one yet. Claiming gives you $100,000 of paper money to trade with.", buttons: openIn(appUrl, "/", "Claim it in Elyra") };
  }
  const funds = account.funds;
  const positions = open.map(
    (position) => `${sideWord(position.side)} ${esc(position.coin)} · entry ${formatPriceUsd(position.entryPrice)} · TP ${formatPriceUsd(position.takeProfit)} · SL ${formatPriceUsd(position.stopLoss)} · ${esc(position.ruleName)}`,
  );
  return {
    html: [
      `<b>Paper account</b>${account.active ? " · orders go here" : " · Live is selected for orders"}`,
      [
        `Equity ${usd(funds.equityUsd)} · available ${usd(funds.availableUsd)}`,
        `Balance ${usd(funds.balanceUsd)} (started at ${usd(funds.startingUsd)}, realised ${signedUsd(funds.realisedUsd)})`,
        `Unrealised ${signedUsd(funds.unrealisedUsd)} · margin in use ${usd(funds.marginUsd)}`,
        `${funds.openPositions} open position${funds.openPositions === 1 ? "" : "s"} · ${funds.restingOrders} resting order${funds.restingOrders === 1 ? "" : "s"}`,
      ].join("\n"),
      positions.length > 0 ? `<b>Open</b>\n${positions.join("\n")}` : null,
      funds.unmarked > 0 ? `<i>${funds.unmarked} position${funds.unmarked === 1 ? " has" : "s have"} no price right now and ${funds.unmarked === 1 ? "is" : "are"} counted flat.</i>` : null,
      "<i>Paper money only. The balance is your starting amount plus every paper result since you started, after fees.</i>",
    ]
      .filter((part): part is string => part !== null)
      .join("\n\n"),
    buttons: openIn(appUrl, "/", "Trade on the chart"),
  };
}

/* ---------------------------------------------------------------------------
   Trading automation
--------------------------------------------------------------------------- */

export function renderAutomation(input: { settings: SettingsView; rules: readonly RuleView[]; positions: readonly PositionView[]; live: { enabled: boolean; network: string } }, appUrl: string, now: number): View {
  const open = input.positions.filter((position) => position.status === "open" || position.status === "opening");
  const today = new Date(now).toISOString().slice(0, 10);
  const closedToday = input.positions.filter((position) => position.status === "closed" && (position.closedAt ?? "").startsWith(today));
  const todayPnl = closedToday.reduce((sum, position) => sum + (position.realisedPnlUsd ?? 0), 0);
  const rules = input.rules.map(
    (rule) =>
      `<b>${esc(rule.name)}</b> · ${rule.enabled ? "On" : "Off"} · ${rule.mode === "live" ? "Live" : "Paper"}\n` +
      `${sideWord(rule.side)} ${esc(rule.coin)} · ${esc(rule.interval)} · $${rule.sizeUsd} at ${rule.leverage}x · TP ${rule.takeProfitPct}% · SL ${rule.stopLossPct}%` +
      (rule.lastNote === null ? "" : `\n<i>${esc(rule.lastNote)}</i>`),
  );
  const positions = open.map(
    (position) =>
      `${sideWord(position.side)} ${esc(position.coin)} · ${position.mode === "live" ? "Live" : "Paper"} · entry ${formatPriceUsd(position.entryPrice)} · TP ${formatPriceUsd(position.takeProfit)} · SL ${formatPriceUsd(position.stopLoss)} · ${esc(position.ruleName)}`,
  );
  return {
    html: [
      `<b>Automation</b>${input.settings.paused ? " · paused" : ""}`,
      `Daily loss limit ${usd(input.settings.dailyLossLimitUsd, 0)} · at most ${input.settings.maxOpenPositions} open · live orders ${input.live.enabled ? `on (${esc(input.live.network)})` : "off on this server"}`,
      rules.length > 0 ? `<b>Rules</b>\n\n${rules.join("\n\n")}` : "<b>Rules</b>\nNone yet.",
      positions.length > 0 ? `<b>Open positions</b>\n${positions.join("\n")}` : "<b>Open positions</b>\nNone.",
      closedToday.length > 0 ? `<b>Closed today</b>  ${closedToday.length} · ${signedUsd(todayPnl)} after fees` : null,
      "<i>Every entry carries its take-profit and stop-loss. Close a position or switch a rule in Elyra.</i>",
    ]
      .filter((part): part is string => part !== null)
      .join("\n\n"),
    buttons: openIn(appUrl, "/automation"),
  };
}

/* ---------------------------------------------------------------------------
   AI funds — returns per unit, so capital moving is never performance
--------------------------------------------------------------------------- */

export function renderFunds(response: FundsResponse, appUrl: string): View {
  if (response.error !== null) return { html: `<b>AI funds</b>\n\n${esc(response.error)}` };
  if (response.funds.length === 0) return { html: "<b>AI funds</b>\n\nNo fund yet. A fund is born on paper and graduates to live.", buttons: openIn(appUrl, "/funds", "Write a charter") };
  const rows = response.funds.map(
    (fund) =>
      `<b>${esc(fund.name)}</b> · ${fund.mode === "live" ? "Live" : "Paper"} · ${esc(fund.status.replace(/_/g, " "))}\n` +
      `NAV ${usd(fund.navUsd)} · return ${signedPct(fund.returnPct)} · drawdown ${signedPct(fund.drawdownPct === null ? null : -Math.abs(fund.drawdownPct))}` +
      (fund.manager === null ? " · no manager" : ` · managed by ${esc(fund.manager.name)}`) +
      (fund.haltReason === null ? "" : `\n<i>Halted: ${esc(fund.haltReason)}</i>`),
  );
  return {
    html: ["<b>AI funds</b>", rows.join("\n\n"), "<i>Returns are per unit, so money moving in or out never reads as performance. Elyra holds no key that can withdraw.</i>"].join("\n\n"),
    buttons: openIn(appUrl, "/funds"),
  };
}

/* ---------------------------------------------------------------------------
   Copy trading — a person is shown by handle, never by wallet
--------------------------------------------------------------------------- */

export function renderCopy(response: CopyResponse, appUrl: string): View {
  if (response.error !== null) return { html: `<b>Copy trading</b>\n\n${esc(response.error)}` };
  const follows = (response.mine?.follows ?? []).map(
    (follow) =>
      `<b>${esc(follow.leaderName)}</b>${follow.leaderHandle === null ? "" : ` by @${esc(follow.leaderHandle)}`} · ${follow.enabled ? "copying" : "paused"} · ${follow.mode === "live" ? "Live" : "Paper"}\n` +
      `$${follow.sizeUsd} an entry · up to ${follow.maxLeverage}x · ${follow.openCopies} open` +
      (follow.leaderShared ? "" : "\n<i>The leader stopped sharing this set; no new entries are copied.</i>"),
  );
  const leaders = response.leaders.slice(0, 6).map(
    (leader) => `${esc(leader.name)}${leader.house ? " (Elyra)" : leader.handle === null ? "" : ` by @${esc(leader.handle)}`} · ${leader.followers} following · ${leader.open} open`,
  );
  return {
    html: [
      "<b>Copy trading</b>",
      follows.length > 0 ? `<b>You copy</b>\n\n${follows.join("\n\n")}` : "You do not copy anyone yet.",
      leaders.length > 0 ? `<b>Shared sets</b>\n${leaders.join("\n")}` : null,
      "<i>A set's record is only what it has traded. Follow, pause or stop in Elyra.</i>",
    ]
      .filter((part): part is string => part !== null)
      .join("\n\n"),
    buttons: openIn(appUrl, "/automation/copy"),
  };
}

/* ---------------------------------------------------------------------------
   Arena — points and paper, scored on calibration
--------------------------------------------------------------------------- */

export function renderArena(state: ArenaResponse, appUrl: string, now: number): View {
  if (state.error !== null) return { html: `<b>Arena</b>\n\n${esc(state.error)}` };
  const open = state.myCalls.filter((call) => call.status === "open");
  const settled = state.myCalls.filter((call) => call.status === "hit" || call.status === "miss");
  const hits = settled.filter((call) => call.status === "hit").length;
  const puzzle = state.puzzle;
  const leagues = state.leagues.map(
    (league) =>
      `<b>${esc(league.name)}</b> · round ${league.round} of ${league.rounds}${league.rank === null ? "" : ` · rank ${league.rank}`}${league.record === null ? "" : ` · ${esc(league.record)}`}` +
      (league.onClock?.me ? " · <b>your pick</b>" : ""),
  );
  return {
    html: [
      `<b>Arena</b>${state.profile.handle === null ? "" : ` · @${esc(state.profile.handle)}`}`,
      `Points this week: ${state.points.budget - state.points.spent} of ${state.points.budget} left · season ${state.points.seasonNet >= 0 ? "+" : ""}${state.points.seasonNet}`,
      puzzle === null
        ? esc(state.puzzleError ?? "No puzzle today.")
        : `<b>Puzzle #${puzzle.number}</b> · rating ${Math.round(puzzle.rating)} · streak ${puzzle.streak}${puzzle.answer === null ? " · not answered yet" : ` · ${puzzle.answer.correct ? "right" : "wrong"} today`}`,
      `<b>Your calls</b>  ${open.length} open · ${hits} of ${settled.length} settled hit` +
        (open.length > 0 ? `\n${open.slice(0, 5).map((call) => `${esc(call.statement)} · ${call.confidence}% · settles ${until(call.resolvesAt, now)}`).join("\n")}` : ""),
      leagues.length > 0 ? `<b>Leagues</b>\n${leagues.join("\n")}` : null,
      "<i>Points and paper only: nothing in the Arena moves money, and points cannot be bought or cashed out.</i>",
    ]
      .filter((part): part is string => part !== null)
      .join("\n\n"),
    buttons: openIn(appUrl, "/arena", "Play in Elyra"),
  };
}

/* ---------------------------------------------------------------------------
   Referrals
--------------------------------------------------------------------------- */

export function renderReferrals(stats: ReferralStats, appUrl: string): View {
  return {
    html: [
      "<b>Referrals</b>",
      stats.referralUrl === null ? "Your referral link is not ready yet." : `Your link: ${esc(stats.referralUrl)}`,
      `${stats.totalPoints.toLocaleString("en-US")} points · ${stats.totalReferrals} referred · ${stats.activatedReferrals} activated · ${stats.pendingReferrals} pending`,
      `<i>A referral activates when the person ${esc(stats.activationRequirement)}. Each activation is ${stats.activationPoints} points.</i>`,
    ].join("\n\n"),
    buttons: openIn(appUrl, "/referrals"),
  };
}

/* ---------------------------------------------------------------------------
   Agents and their rails — read only; approvals happen on the web
--------------------------------------------------------------------------- */

export function renderAgents(response: RailsResponse, appUrl: string, now: number): View {
  if (response.error !== null) return { html: `<b>Agents</b>\n\n${esc(response.error)}` };
  const pending = response.intents.filter((intent) => intent.status === "pending");
  const agents = response.agents.map(
    (agent) => `${esc(agent.name)} · ${agent.mandate === null ? "no mandate" : `mandate live · ${usd(agent.spentTodayUsd)} used today`}${agent.lastUsedAt === null ? "" : ` · last seen ${esc(ago(agent.lastUsedAt, now))}`}`,
  );
  /* The summary is normalised by code; an agent's memo is text it wrote and is never shown here. */
  const asks = pending.slice(0, 6).map((intent) => `${esc(intent.agent)} asks: ${esc(intent.summary)}${intent.usdValue === null ? "" : ` (${usd(intent.usdValue)})`} · ${esc(ago(intent.createdAt, now))}`);
  return {
    html: [
      "<b>Agents</b>",
      agents.length > 0 ? agents.join("\n") : "No agent keys yet.",
      asks.length > 0 ? `<b>Waiting for you</b> (${pending.length})\n${asks.join("\n")}` : "Nothing waiting for your decision.",
      "<i>Approve or decline in Elyra: a swap or payment is signed in your own wallet, and a chat tap is not a signature.</i>",
    ].join("\n\n"),
    buttons: openIn(appUrl, "/agents", "Review in Elyra"),
  };
}

/* ---------------------------------------------------------------------------
   Tokenized stocks — one token against one share, and it says so
--------------------------------------------------------------------------- */

const ISSUER_WORD = { sunrise: "Backpack (Sunrise)", backed: "xStocks", ondo: "Ondo", robinhood: "Robinhood" } as const;

/** The shares a typed word means: the share's ticker, one of its tokens' symbols (TSLAx, TSLAon), or a word of the company's name. */
export function stockGroupsFor(groups: EquitiesCatalogue["groups"], typed: string): EquitiesCatalogue["groups"] {
  const upper = typed.trim().toUpperCase();
  const byTicker = groups.filter((group) => group.ticker === upper || group.tokens.some((token) => token.symbol.toUpperCase() === upper));
  if (byTicker.length > 0 || upper.length < 3) return byTicker;
  const lower = typed.trim().toLowerCase();
  return groups.filter((group) => group.name.toLowerCase().split(/[^a-z0-9]+/).some((word) => word.startsWith(lower)));
}

export function renderStocks(catalogue: EquitiesCatalogue, ticker: string | null, appUrl: string, limit = 10): View {
  const found = ticker === null ? catalogue.groups : stockGroupsFor(catalogue.groups, ticker);
  const groups = found.slice(0, limit);
  if (groups.length === 0) return { html: `<b>Tokenized stocks</b>\n\n${ticker === null ? "None could be read just now." : `No token for ${esc(ticker.toUpperCase())}.`}` };
  const rows = groups.map((group) => {
    const tokens = group.tokens.map(
      (token) =>
        `  ${esc(token.symbol)} (${ISSUER_WORD[token.issuer]}${token.chain === "robinhood" ? ", Robinhood Chain, read-only" : ""}) ${token.priceUsd === null ? "—" : formatPriceUsd(token.priceUsd)}` +
        (token.premiumPct === null ? "" : ` · ${signedPct(token.premiumPct)} vs the share`) +
        (token.swap === null ? "" : " · in the swap"),
    );
    return `<b>${esc(group.ticker)}</b> ${esc(group.name)} · share ${group.shareUsd === null ? "—" : formatPriceUsd(group.shareUsd)}${group.session === null || group.session === "regular" ? "" : ` (${esc(group.session)})`}\n${tokens.join("\n")}`;
  });
  return {
    html: [
      "<b>Tokenized stocks</b>",
      rows.join("\n\n"),
      found.length > groups.length ? `<i>${found.length - groups.length} more share${found.length - groups.length === 1 ? "" : "s"} in Elyra — or send one: <code>/stocks NVDA</code>, <code>/stocks TSLAx</code>, <code>/stocks apple</code>.</i>` : null,
      ...catalogue.notes.map((note) => `<i>${esc(note)}</i>`),
      "<i>A token is not the share, and redemption is not guaranteed. The premium compares one token with one share. A token marked “in the swap” is bought in Elyra's swap, signed in your wallet; Robinhood's are read-only.</i>",
    ]
      .filter((part): part is string => part !== null)
      .join("\n\n"),
    buttons: openIn(appUrl, "/stocks"),
  };
}

/* ---------------------------------------------------------------------------
   Market analysis — the agent's own tools, so a command and a question agree
--------------------------------------------------------------------------- */

export function renderTokenOverview(overview: TokenOverview): View {
  const name = overview.symbol === null ? esc(overview.mint ?? overview.query) : `${esc(overview.name ?? overview.symbol)} (${esc(overview.symbol)})`;
  const market = overview.market;
  const solana = overview.onSolana;
  const lines = [
    `<b>${name}</b>`,
    overview.price === null ? "No price right now." : `Price ${formatPriceUsd(overview.price.usd)} (${PRICE_SOURCE_NAME[overview.price.source]})`,
    market === null
      ? null
      : [
          `24h ${signedPct(market.change24hPct)} · 7d ${signedPct(market.change7dPct)}${market.rank === null ? "" : ` · rank #${market.rank}`}`,
          `Market cap ${compact(market.marketCapUsd)} · FDV ${compact(market.fdvUsd)} · 24h volume ${compact(market.volume24hUsd)}`,
          market.athUsd === null ? null : `All-time high ${formatPriceUsd(market.athUsd)} (${signedPct(market.athChangePct)})`,
          "<i>Market data: CoinGecko.</i>",
        ]
          .filter((line): line is string => line !== null)
          .join("\n"),
    solana === null
      ? null
      : `On Solana: ${solana.holderCount === null ? "holders —" : `${solana.holderCount.toLocaleString("en-US")} holders`} · liquidity ${compact(solana.liquidityUsd)} · 24h volume ${compact(solana.volume24hUsd)} <i>(Jupiter)</i>`,
    ...overview.notes.map((note) => `<i>${esc(note)}</i>`),
  ];
  return { html: lines.filter((line): line is string => line !== null).join("\n\n") };
}

export function renderSafety(report: { mint: string; symbol: string | null; safety: SafetyReport; rugcheck: { riskScore: number | null; risks: Array<{ name: string; level: string }> } | null; identity?: string }): View {
  const who = report.symbol === null ? `<code>${esc(report.mint)}</code> (not on Elyra's verified list — shown by address only)` : esc(report.symbol);
  const deductions = report.safety.deductions.map((deduction) => `−${deduction.points} ${esc(deduction.reason)} <i>(${deduction.source === "chain" ? "on-chain" : "Jupiter"})</i>`);
  return {
    html: [
      `<b>Safety check</b> · ${who}`,
      `<b>${report.safety.score} / 100</b> · ${report.safety.risk} risk (higher is safer)`,
      deductions.length > 0 ? deductions.join("\n") : "No deductions.",
      ...report.safety.notes.map((note) => `<i>${esc(note)}</i>`),
      report.rugcheck === null
        ? null
        : `<b>Rugcheck's own reading</b> (its scale, higher is riskier): ${report.rugcheck.riskScore ?? "—"}` +
          (report.rugcheck.risks.length > 0 ? `\n${report.rugcheck.risks.slice(0, 6).map((risk) => `${esc(risk.name)} (${esc(risk.level)})`).join(" · ")}` : ""),
    ]
      .filter((part): part is string => part !== null)
      .join("\n\n"),
  };
}

export function renderMacro(snapshot: { rows: MacroRow[]; vix: { level: number; regime: string } | null; notes: string[] }): View {
  const rows = snapshot.rows.map((row) => {
    const value = row.value === null ? "—" : row.unit === "USD" ? formatPriceUsd(row.value) : row.unit === "%" ? `${row.value.toFixed(2)}%` : row.value.toFixed(2);
    return `${esc(row.name)} ${value} · ${signedPct(row.changePct)}`;
  });
  return {
    html: [
      "<b>Macro</b>",
      rows.join("\n"),
      snapshot.vix === null ? null : `VIX ${snapshot.vix.level.toFixed(1)} — ${esc(snapshot.vix.regime)}`,
      ...snapshot.notes.map((note) => `<i>${esc(note)}</i>`),
      "<i>Changes are against the previous close. Levels are Pyth's where Pyth carries them, else Yahoo Finance's.</i>",
    ]
      .filter((part): part is string => part !== null)
      .join("\n\n"),
  };
}
