import { escapeHtml, linkableHost } from "@/lib/agent/format/telegram";
import { marketFor } from "@/lib/autotrade/rules";
import { briefingText } from "@/lib/briefing/format";
import type { BriefingResponse } from "@/lib/briefing/types";
import type { DeskResponse, DeskRunView } from "@/lib/desk/types";
import type { EventItem, EventsPage } from "@/lib/events/types";
import { formatCompactUsd, formatPriceUsd } from "@/lib/format";
import type { MarketsOverview } from "@/lib/markets/types";
import type { BasketsResponse, PolyScanResponse } from "@/lib/poly/types";
import type { ArbitrageRow } from "@/lib/research/arbitrageMath";
import type { Sentiment } from "@/lib/research/sentimentMath";
import type { AutoBuysResponse, ReadView, SmartMoneyResponse } from "@/lib/scout/types";

/* ---------------------------------------------------------------------------
   Telegram's rendering of the website's features.

   Each function takes exactly what the website's own route answers — the
   same server function produced it (lib/telegram/feature-commands.ts) — and
   writes it as Telegram HTML. Nothing here fetches, decides or computes a
   figure the page does not show: a number in the chat and a number on the
   page come from one place, or they could disagree.

   Telegram's HTML takes b, i, u, s, code, pre and a only. Every string that
   came from outside Elyra — a headline, a market question, a post — is
   escaped, and a link is a link only to a host Elyra's replies may point at
   (`linkableHost`); any other address is printed in full.

   Pure, so it is tested directly against fixtures.
--------------------------------------------------------------------------- */

export interface View {
  html: string;
  buttons?: Array<Array<{ text: string; url?: string; callbackData?: string }>>;
}

export const esc = escapeHtml;

export const usd = (value: number | null | undefined, digits = 2): string =>
  value === null || value === undefined || !Number.isFinite(value)
    ? "—"
    : value.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits });

export const compact = (value: number | null | undefined): string =>
  value === null || value === undefined || !Number.isFinite(value) ? "—" : formatCompactUsd(value);

/** A signed percentage — the sign is the cue, never colour alone. */
export const signedPct = (value: number | null | undefined, digits = 2): string =>
  value === null || value === undefined || !Number.isFinite(value) ? "—" : `${value > 0 ? "+" : ""}${value.toFixed(digits)}%`;

export const signedUsd = (value: number | null | undefined): string =>
  value === null || value === undefined || !Number.isFinite(value) ? "—" : `${value >= 0 ? "+" : "−"}${usd(Math.abs(value))}`;

const cents = (price: number) => `${(price * 100).toFixed(price < 0.1 || price > 0.9 ? 1 : 0)}¢`;

/** "4m ago", "3h ago", "2d ago" — against an explicit clock, never Date.now() inside. */
export function ago(at: string | null | undefined, now: number): string {
  if (at === null || at === undefined) return "";
  const ms = now - Date.parse(at);
  if (!Number.isFinite(ms)) return "";
  if (ms < 60_000) return "just now";
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

/** "in 3h 20m" — until a future moment. */
export function until(at: string, now: number): string {
  const ms = Date.parse(at) - now;
  if (!Number.isFinite(ms) || ms <= 0) return "now";
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `in ${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `in ${hours}h ${minutes % 60}m`;
  return `in ${Math.floor(hours / 24)}d ${hours % 24}h`;
}

/** A link only to a host Elyra links to; anything else keeps its address in plain sight. */
export function link(label: string, url: string): string {
  if (!linkableHost(url)) return `${esc(label)} (${esc(url)})`;
  return `<a href="${esc(url).replace(/"/g, "&quot;")}">${esc(label)}</a>`;
}

/** The "open it in Elyra" button under a reply: the web is where anything is confirmed. */
export function openIn(appUrl: string, path: string, text = "Open in Elyra"): View["buttons"] {
  return [[{ text, url: `${appUrl.replace(/\/$/, "")}${path}` }]];
}

/* ---------------------------------------------------------------------------
   Daily Briefing — the very text the page's Copy button gives
--------------------------------------------------------------------------- */

export function renderBriefing(response: BriefingResponse, appUrl: string, now: number): View {
  const briefing = response.briefing;
  if (briefing === null) {
    const next = response.nextAt === null ? "" : ` Today's is published ${until(response.nextAt, now)}.`;
    return { html: `<b>Elyra Daily Briefing</b>\n\n${esc(response.error ?? "No briefing has been published yet.")}${next}` };
  }
  /* The copy text is plain; it is escaped whole, so a headline can never become markup. */
  const text = esc(briefingText(briefing, "en"));
  const sources = briefing.items
    .map((item, index) => (item.sources.length === 0 ? null : `${index + 1}. ${esc(item.sources.map((source) => source.name).join(", "))}`))
    .filter((line): line is string => line !== null);
  const more: string[] = [];
  if (briefing.extras.gainers.length > 0 || briefing.extras.losers.length > 0) {
    const movers = [...briefing.extras.gainers, ...briefing.extras.losers].map((mover) => `${esc(mover.symbol)} ${signedPct(mover.changePct, 1)}`);
    more.push(`<b>Movers</b>  ${movers.join(" · ")}`);
  }
  if (briefing.extras.yields.length > 0) {
    more.push(`<b>Stablecoin yields</b>  ${briefing.extras.yields.slice(0, 4).map((entry) => `${esc(entry.name)} ${entry.apyPct.toFixed(2)}%`).join(" · ")}`);
  }
  return {
    html: [
      text,
      more.length > 0 ? more.join("\n") : null,
      sources.length > 0 ? `<i>Sources</i>\n${sources.join("\n")}` : null,
      `<i>Published ${esc(briefing.publishedAt.slice(0, 16).replace("T", " "))} UTC. Every item is written from its source's own facts.</i>`,
    ]
      .filter((part): part is string => part !== null)
      .join("\n\n"),
    buttons: openIn(appUrl, "/briefing", "Read with sources"),
  };
}

/* ---------------------------------------------------------------------------
   Events
--------------------------------------------------------------------------- */

const EVENT_LABEL: Record<EventItem["category"], string> = {
  hack: "Hack",
  collapse: "Collapse",
  upgrade: "Upgrade",
  halving: "Halving",
  etf: "ETF",
  regulation: "Regulation",
  milestone: "Milestone",
  market: "Market move",
};

const EVENT_BY: Record<EventItem["source"], string> = {
  ai: "Elyra's AI",
  defillama: "DefiLlama's hack record",
  history: "Elyra's reviewed history",
};

export function renderEvents(page: EventsPage, filterLabel: string, appUrl: string, now: number, limit = 6): View {
  if (page.error !== null) return { html: `<b>Events</b>\n\n${esc(page.error)}` };
  if (page.items.length === 0) return { html: `<b>Events · ${esc(filterLabel)}</b>\n\nNothing here yet.` };
  const items = page.items.slice(0, limit).map((item) => {
    const money = item.amountUsd === null ? "" : ` · ${compact(item.amountUsd)} lost${item.returnedUsd ? `, ${compact(item.returnedUsd)} returned` : ""}`;
    const body = item.body.length > 600 ? `${item.body.slice(0, 597)}…` : item.body;
    return [
      `<b>${esc(item.title)}</b>`,
      `<i>${EVENT_LABEL[item.category]} · ${esc(ago(item.at, now))} · ${EVENT_BY[item.source]}${money}</i>`,
      esc(body),
      item.link === null ? null : link(item.link.label, item.link.url),
    ]
      .filter((line): line is string => line !== null && line !== "")
      .join("\n");
  });
  return {
    html: [`<b>Events · ${esc(filterLabel)}</b>`, ...items].join("\n\n"),
    buttons: openIn(appUrl, "/events", "Like, save or share in Elyra"),
  };
}

/* ---------------------------------------------------------------------------
   World markets
--------------------------------------------------------------------------- */

const SESSION_WORD = { open: "Open", pre: "Pre-market", post: "After hours", break: "Lunch break", closed: "Closed" } as const;

export function renderWorld(overview: MarketsOverview): View {
  if (overview.error !== null && overview.exchanges.length === 0) return { html: `<b>World markets</b>\n\n${esc(overview.error)}` };
  const open = overview.exchanges.filter((exchange) => exchange.session?.kind === "open");
  const rows = overview.exchanges.map((exchange) => {
    const session = exchange.session === null ? "Hours unknown" : SESSION_WORD[exchange.session.kind];
    const when =
      exchange.session === null
        ? ""
        : exchange.session.kind === "open" && exchange.session.closesInMin !== null
          ? `, closes in ${Math.floor(exchange.session.closesInMin / 60)}h ${exchange.session.closesInMin % 60}m`
          : exchange.session.opensInMin !== null
            ? `, opens in ${Math.floor(exchange.session.opensInMin / 60)}h ${exchange.session.opensInMin % 60}m`
            : "";
    const lead = exchange.benchmarks[0];
    const index = lead === undefined ? "" : ` · ${esc(lead.label)} ${signedPct(lead.changePct)}`;
    return `${esc(exchange.city)} — ${session}${when}${index}`;
  });
  const global = overview.global.slice(0, 6).map((quote) => `${esc(quote.label)} ${signedPct(quote.changePct)}`);
  return {
    html: [
      `<b>World markets</b> · ${open.length} of ${overview.exchanges.length} open`,
      rows.join("\n"),
      global.length > 0 ? `<b>Global</b>\n${global.join(" · ")}` : null,
      "<i>Changes are against the previous close. Sessions and holidays are Pyth's published schedule.</i>",
    ]
      .filter((part): part is string => part !== null)
      .join("\n\n"),
  };
}

/* ---------------------------------------------------------------------------
   Market sentiment — the readings side by side, no blended score
--------------------------------------------------------------------------- */

export function renderSentiment(read: Sentiment): View {
  const lines = ["<b>Market sentiment</b>"];
  if (read.fearGreed !== null) {
    const fg = read.fearGreed;
    lines.push(
      `<b>Fear &amp; Greed</b>  ${fg.value} · ${esc(fg.classification)}` +
        (fg.yesterday === null ? "" : ` · yesterday ${fg.yesterday}`) +
        (fg.weekAgo === null ? "" : ` · a week ago ${fg.weekAgo}`),
    );
  }
  if (read.positioning !== null) {
    const p = read.positioning;
    lines.push(
      [
        `<b>Positioning</b> (Hyperliquid, ${p.markets} liquid perps)`,
        `Positive funding on ${p.positiveFundingPct.toFixed(0)}% — longs paying shorts`,
        `OI-weighted funding ${signedPct(p.weightedFundingApr, 1)} a year · open interest ${compact(p.totalOpenInterestUsd)}`,
        `<b>Breadth</b>  ${p.upPct.toFixed(0)}% up today · median move ${signedPct(p.medianChangePct)}`,
        ...p.majors.map((major) => `${esc(major.symbol)} ${signedPct(major.change24hPct)} · funding ${signedPct(major.fundingAprPct, 1)} a year`),
      ].join("\n"),
    );
  }
  for (const note of read.notes) lines.push(`<i>${esc(note)}</i>`);
  lines.push("<i>Each reading is shown as it is. There is no blended score.</i>");
  return { html: lines.join("\n\n") };
}

/* ---------------------------------------------------------------------------
   Arbitrage — an observation, never acted on
--------------------------------------------------------------------------- */

export function renderArbitrage(scan: { rows: ArbitrageRow[]; notes: string[] }, limit = 8): View {
  /* What is left after fees, best first: the rows nearest to paying lead, not the ones fees eat most. */
  const ranked = scan.rows
    .filter((row) => row.netBasisBps !== null || row.fundingSpreadApr !== null)
    .sort((a, b) => (b.netBasisBps ?? Number.NEGATIVE_INFINITY) - (a.netBasisBps ?? Number.NEGATIVE_INFINITY))
    .slice(0, limit);
  const rows = ranked.map((row) => {
    const basis = row.basisBps === null ? "basis —" : `basis ${row.basisBps > 0 ? "+" : ""}${row.basisBps.toFixed(1)} bp (${row.basisSide === "perp-rich" ? "perp rich" : row.basisSide === "perp-cheap" ? "perp cheap" : "flat"})`;
    const net = row.netBasisBps === null ? "" : `, ${row.netBasisBps.toFixed(1)} bp after fees`;
    const funding = row.fundingSpreadApr === null ? "" : ` · funding spread ${row.fundingSpreadApr > 0 ? "+" : ""}${row.fundingSpreadApr.toFixed(1)} pts a year`;
    return `<b>${esc(row.symbol)}</b>  ${basis}${net}${funding}`;
  });
  return {
    html: [
      "<b>Arbitrage</b> · Hyperliquid perps against Binance",
      rows.length > 0 ? rows.join("\n") : "No comparable market right now.",
      ...scan.notes.map((note) => `<i>${esc(note)}</i>`),
      "<i>Net of base-tier taker fees. An observation: nothing in Elyra trades a gap or places an order on Binance.</i>",
    ].join("\n\n"),
  };
}

/* ---------------------------------------------------------------------------
   Smart money — every count and dollar figure labelled with what it is
--------------------------------------------------------------------------- */

export function renderSmartMoney(board: SmartMoneyResponse, hours: number, now: number): View {
  const head = `<b>Smart money · last ${hours} h</b>`;
  if (board.error !== null) return { html: `${head}\n\n${esc(board.error)}` };
  const coverage =
    board.cohort.wallets > 0
      ? `${board.cohort.read} of ${board.cohort.wallets} wallets read${board.cohort.at === null ? "" : ` · updated ${ago(board.cohort.at, now)}`}`
      : null;
  const signals =
    board.signals.length === 0
      ? `No signal in the last ${hours} h — smart money is not crowding into one side of anything.`
      : board.signals
          .map(
            (signal) =>
              `<b>${esc(signal.coin)}</b> opening ${signal.side === "long" ? "longs" : "shorts"} · ${signal.wallets} wallet${signal.wallets === 1 ? "" : "s"} for, ${signal.against} against · ${compact(signal.usd)} ${signal.side === "long" ? "bought" : "sold"}`,
          )
          .join("\n");
  const flows = board.flows.slice(0, 8).map(
    (flow) =>
      `<b>${esc(flow.coin)}</b>  bought ${compact(flow.boughtUsd)} · sold ${compact(flow.soldUsd)}\n` +
      `  opened: ${flow.openedLong} long, ${flow.openedShort} short · closed: ${flow.closedLong} long, ${flow.closedShort} short`,
  );
  return {
    html: [
      head,
      coverage === null ? null : `<i>${coverage}</i>`,
      `<b>Signals</b> — at least three of the cohort opened the same side, few the other\n${signals}`,
      flows.length > 0 ? `<b>Cohort activity</b> — wallets counted once each\n${flows.join("\n")}` : null,
      "<i>Bought and sold are every fill the cohort made in that market in the window, opening or closing. Hyperliquid's most profitable traders over 30 days, from its public data. Observational, not advice.</i>",
    ]
      .filter((part): part is string => part !== null)
      .join("\n\n"),
  };
}

export function renderListings(input: { announcements: SmartMoneyResponse["announcements"]; feeds: SmartMoneyResponse["feeds"] }, now: number, limit = 10): View {
  const feeds = input.feeds.map((feed) => `${feed.exchange} ${feed.ok ? "read" : "unreadable"}`).join(" · ");
  const rows = input.announcements.slice(0, limit).map((entry) =>
    [
      `<b>${esc(entry.exchange)} · ${entry.kind === "listing" ? "Listing" : "Delisting"}</b> · ${esc(ago(entry.at, now))}`,
      link(entry.title, entry.url),
      entry.coins.length > 0 ? `Trades on Hyperliquid: ${esc(entry.coins.join(", "))}` : null,
    ]
      .filter((line): line is string => line !== null)
      .join("\n"),
  );
  return {
    html: [
      "<b>Official listing announcements</b>",
      `<i>From the exchanges' own feeds, not posts about them. ${esc(feeds)}</i>`,
      rows.length > 0 ? rows.join("\n\n") : "No crypto listing announced in the last week.",
    ].join("\n\n"),
  };
}

/* ---------------------------------------------------------------------------
   Poly scan and baskets
--------------------------------------------------------------------------- */

export function renderPolyScan(scan: PolyScanResponse, categoryLabel: string, appUrl: string, now: number, limit = 8): View {
  const head = `<b>Polymarket smart money · ${esc(categoryLabel)}</b>`;
  if (scan.read.smartMoney === false) return { html: `${head}\n\nCould not be read just now.` };
  const rows = scan.smartMoney.slice(0, limit).map(
    (entry) =>
      `<b>${esc(entry.title)}</b>\n` +
      `${esc(entry.outcome)} · ${entry.wallets} wallet${entry.wallets === 1 ? "" : "s"} for, ${entry.against} against · ${compact(entry.valueUsd)} held\n` +
      `Entry ≈${cents(entry.avgEntry)} → now ${cents(entry.price)}`,
  );
  return {
    html: [
      head,
      `<i>${scan.wallets.read} of ${scan.wallets.asked} wallets read · 30-day leaderboard · updated ${esc(ago(scan.at, now))}</i>`,
      rows.length > 0 ? rows.join("\n\n") : "The top wallets do not agree on any open outcome right now.",
      "<i>An outcome shows when at least three top wallets hold it and two thirds of those in the market agree. Entry is their average price, weighted by what each holds. Elyra places no Polymarket orders.</i>",
    ].join("\n\n"),
    buttons: openIn(appUrl, "/scout?tab=polyscan", "Build a paper basket"),
  };
}

export function renderBaskets(response: BasketsResponse, appUrl: string): View {
  if (response.error !== null) return { html: `<b>Poly baskets</b>\n\n${esc(response.error)}` };
  if (response.baskets.length === 0) {
    return { html: "<b>Your paper baskets</b>\n\nNone yet. Choose outcomes in Poly scan to build your first.", buttons: openIn(appUrl, "/scout?tab=polyscan", "Open Poly scan") };
  }
  const rows = response.baskets.map(
    (basket) =>
      `<b>${esc(basket.name)}</b>\n` +
      `Cost ${usd(basket.costUsd)} · worth at the bids ${usd(basket.valueUsd)} · ${signedPct(basket.pnlPct)}\n` +
      `${basket.settledLegs} of ${basket.legs.length} outcomes settled`,
  );
  return {
    html: [
      "<b>Your paper baskets</b>",
      rows.join("\n\n"),
      "<i>Paper only. Values use the bids available to sell into, so thin liquidity can put the value below the midpoint.</i>",
    ].join("\n\n"),
    buttons: openIn(appUrl, "/scout?tab=baskets"),
  };
}

/* ---------------------------------------------------------------------------
   Scout — a read, with every claim graded by its evidence
--------------------------------------------------------------------------- */

const GRADE_WORD = { confirmed: "Confirmed", reported: "Reported", unverified: "Unverified", speculation: "Speculation", opinion: "Opinion" } as const;
const TIER_WORD = { primary: "from the party itself", newsroom: "a newsroom", unverified: "an unverified source" } as const;

export function renderScoutRead(read: ReadView, now: number, limit = 6): View {
  const who = read.party ?? read.author;
  const header = [
    `<b>${esc(read.title ?? "Scout read")}</b>`,
    `<i>${who === null ? "" : `${esc(who)} · `}${TIER_WORD[read.tier]}${read.publishedAt === null ? "" : ` · ${esc(ago(read.publishedAt, now))}`}</i>`,
    read.url === null ? null : esc(read.url),
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
  const claims = read.claims.slice(0, limit).map((claim) => {
    const lines = [
      `<b>${GRADE_WORD[claim.grade]}</b>${claim.asset === null ? "" : ` · ${esc(claim.asset)}`}${claim.direction === "neutral" ? "" : ` · ${claim.direction}`}`,
      esc(claim.statement),
      `<i>“${esc(claim.quote.length > 220 ? `${claim.quote.slice(0, 217)}…` : claim.quote)}”</i>`,
    ];
    if (claim.confirmedBy !== null) lines.push(`Confirmed by ${esc(claim.confirmedBy.exchange)}'s own announcement: ${link(claim.confirmedBy.title, claim.confirmedBy.url)}`);
    if (Array.isArray(claim.notInFeeds) && claim.asset !== null) lines.push(`No listing of ${esc(claim.asset)} in 21 days of ${esc(claim.notInFeeds.join(", "))} announcements.`);
    return lines.join("\n");
  });
  const assets = read.assets.map(
    (asset) =>
      `<b>${esc(asset.coin)}</b> ${asset.price === null ? "—" : formatPriceUsd(asset.price)} ${signedPct(asset.changePct)} ${asset.changeSince === "published" ? "since published" : "in 24 h"} · ` +
      (asset.flow === null
        ? `no smart-money wallet traded it in ${read.flowHours} h`
        : `smart money opened ${asset.flow.openedLong} long, ${asset.flow.openedShort} short in ${read.flowHours} h`),
  );
  return {
    html: [
      header,
      read.attention.length > 0 ? `<i>Attention words: ${esc(read.attention.join(" · "))}. Loud words do not make a claim more likely.</i>` : null,
      read.summary === null ? null : esc(read.summary),
      claims.length > 0 ? `<b>Claims, strongest evidence first</b>\n\n${claims.join("\n\n")}` : "No claim a trader could check was found in this source.",
      assets.length > 0 ? `<b>Smart-money check</b>\n${assets.join("\n")}` : null,
      `<i>${read.cached ? "Answered from Scout's shared cache — no AI run used." : read.model === null ? "" : `Read by ${esc(read.model)}.`} Nothing read here triggers an order.</i>`,
    ]
      .filter((part): part is string => part !== null && part !== "")
      .join("\n\n"),
  };
}

export function renderAutoBuys(response: AutoBuysResponse, appUrl: string, now: number): View {
  if (response.error !== null) return { html: `<b>Auto-buys</b>\n\n${esc(response.error)}` };
  const rules =
    response.rules.length === 0
      ? "No rules yet."
      : response.rules
          .map((rule) => {
            const trigger =
              rule.trigger === "smart_money"
                ? `when ${rule.minWallets}+ smart-money wallets open ${rule.side === "both" ? "either side" : rule.side === "long" ? "longs" : "shorts"}`
                : "when an exchange officially announces a listing";
            return (
              `<b>${esc(rule.name)}</b> · ${rule.status === "active" ? "On" : "Paused"} · ${rule.mode === "live" ? "Live" : "Paper"}\n` +
              `${trigger}\n$${rule.sizeUsd} at ${rule.leverage}x · take-profit ${rule.takeProfitPct}% · stop-loss ${rule.stopLossPct}% · ${rule.firedToday} of ${rule.maxPerDay} today` +
              (rule.coins.length > 0 ? ` · ${esc(rule.coins.join(", "))}` : "")
            );
          })
          .join("\n\n");
  const fires = response.fires.slice(0, 5).map((fire) => `${esc(fire.coin)} ${fire.side} · ${fire.outcome === "opened" ? "opened" : "not opened"} · ${esc(fire.reason)} · ${esc(ago(fire.at, now))}`);
  return {
    html: [
      "<b>Auto-buys</b>",
      rules,
      fires.length > 0 ? `<b>What the rules did</b>\n${fires.join("\n")}` : null,
      "<i>Only code-detected signals fire a rule — a cohort flow or an official listing. A read never does.</i>",
    ]
      .filter((part): part is string => part !== null)
      .join("\n\n"),
    buttons: openIn(appUrl, "/scout?tab=autobuys", "Manage rules in Elyra"),
  };
}

/* ---------------------------------------------------------------------------
   The Desk
--------------------------------------------------------------------------- */

const HORIZON_WORD: Record<string, string> = { "4h": "4 hours", "24h": "24 hours", "7d": "7 days" };

export function renderDeskRun(run: DeskRunView, now: number): string {
  const label = marketFor(run.market)?.label ?? run.market;
  const title = `<b>${esc(label)}, ${HORIZON_WORD[run.horizon] ?? esc(run.horizon)}</b>`;
  const question = `Will it be true? ${esc(label)} closes above ${formatPriceUsd(run.startPrice)} at ${esc(run.resolvesAt.slice(0, 16).replace("T", " "))} UTC.`;
  if (run.stage === "failed") return [title, question, esc(run.error ?? "The desk stopped partway.")].join("\n");
  if (run.pFinal === null) return [title, question, `In session — at the ${esc(run.stage)} stage.`].join("\n");
  const members = new Map<string, { title: string; p: number | null; lab: string }>();
  for (const turn of run.turns) {
    const previous = members.get(turn.seat);
    if (previous === undefined || turn.round === "review") members.set(turn.seat, { title: turn.title, p: turn.p ?? previous?.p ?? null, lab: turn.lab });
  }
  const votes = [...members.values()].map((member) => `${esc(member.title)} (${esc(member.lab)}) ${member.p === null ? "—" : `${member.p}%`}`);
  const outcome =
    run.status === "open"
      ? `Settles ${until(run.resolvesAt, now)} on Hyperliquid's one-minute close.`
      : run.status === "void"
        ? "Void: Hyperliquid had no price for that minute."
        : `Closed at ${formatPriceUsd(run.settledPrice)}: ${run.status === "up" ? "higher" : "not higher"}.`;
  return [
    title,
    question,
    `<b>The desk: ${run.pFinal}%</b> that it closes higher${run.pIndependent !== null && run.pIndependent !== run.pFinal ? ` (${run.pIndependent}% before review)` : ""}`,
    run.dissent === null ? null : `Dissent: the ${esc(run.dissent.title)} at ${run.dissent.p}%`,
    run.memo === null || run.memoBy !== "chair" ? null : `<i>${esc(run.memo.length > 900 ? `${run.memo.slice(0, 897)}…` : run.memo)}</i>`,
    votes.length > 0 ? `Members: ${votes.join(" · ")}` : null,
    outcome,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

export function renderDesk(state: DeskResponse, appUrl: string, now: number): View {
  const voters = state.seats.filter((seat) => seat.seated && seat.votes).length;
  const latest = state.runs[0] ?? null;
  const board = state.scoreboard.slice(0, 5).map((row, index) => `${index + 1}. ${esc(row.title)}${row.model === null ? "" : ` (${esc(row.model)})`} · Brier ${row.brier === null ? "—" : row.brier.toFixed(3)} · ${row.settled} settled`);
  return {
    html: [
      "<b>The Desk</b> · many models, one committee",
      `${voters} voting member${voters === 1 ? "" : "s"} · ${state.runsLeft} of ${state.runsPerDay} sessions left today · research only, never trades`,
      latest === null ? "No session yet." : renderDeskRun(latest, now),
      board.length > 0 ? `<b>Scoreboard</b> (lower Brier is better; always saying 50% scores 0.250)\n${board.join("\n")}` : "<b>Scoreboard</b>\nNo settled calls yet.",
      "Convene one: <code>/desk BTC 24h</code> — 4h, 24h or 7d, with an optional note after.",
    ].join("\n\n"),
    buttons: openIn(appUrl, "/desk"),
  };
}

/** "BTC 24h worried about CPI" → the desk's ask, or why it cannot be read. */
export function parseDeskAsk(argument: string): { market: string; horizon: "4h" | "24h" | "7d"; note: string } | null {
  const match = /^\s*([A-Za-z0-9:]{2,20})\s+(4h|24h|7d|1d|1w)\b\s*(.*)$/i.exec(argument);
  if (match === null) return null;
  const horizon = match[2].toLowerCase();
  /* Passed through as typed: the desk's own validateAsk resolves it (marketFor ignores case), so kPEPE stays kPEPE. */
  return {
    market: match[1],
    horizon: horizon === "1d" ? "24h" : horizon === "1w" ? "7d" : (horizon as "4h" | "24h" | "7d"),
    note: match[3].trim().slice(0, 280),
  };
}
