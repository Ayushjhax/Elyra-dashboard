import { CATEGORY_LABEL, CATEGORY_ORDER, ELIGIBILITY_NOTE, HOW_IT_WORKS, INCOME_NOTE, NOT_ADVICE_NOTE, RISK_LABEL } from "@/lib/invest/catalog";
import { driftOf, minimumInvestmentUsd, weightedMove } from "@/lib/invest/plan";
import type { PositionUnits, PricedPortfolio } from "@/lib/invest/types";
import { formatPriceUsd } from "@/lib/format";
import { esc, openIn, signedPct, usd, type View } from "@/lib/telegram/feature-views";

/* ---------------------------------------------------------------------------
   Intelligent Portfolios, in Telegram.

   The catalog with its live prices is the same for everyone, so it answers
   in a group too. What a person holds in each — their proven fills, held to
   the wallet's real balance by `heldUnits` — is passed only in a private
   chat (`held` is null otherwise), and the drift is `driftOf`, the page's
   own arithmetic.

   Nothing here buys or rebalances: each holding is a swap signed in the
   person's wallet on the website, which the button opens. The copy is the
   catalog's own notes, so the chat and the page say the same things. Pure.
--------------------------------------------------------------------------- */

export interface InvestInput {
  portfolios: readonly PricedPortfolio[];
  /** Portfolio id → units held, in a private chat; null in a group or when the ledger could not be read. */
  held: Record<string, PositionUnits> | null;
  /** Why `held` is null in a private chat, in words; null otherwise. */
  heldNote: string | null;
  pricing: string | null;
}

/** As the page says it: a 24h move that only some holdings report names how much of the portfolio it covers. */
const coverage = (move: { pct: number | null; coveredBps: number }) =>
  move.pct !== null && move.coveredBps < 10_000 ? ` (${Math.round(move.coveredBps / 100)}% of holdings)` : "";

const pctOfWeight = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%`;

/** The portfolio a typed name means: its id, its name, or the one id it starts. */
export function findPortfolio(portfolios: readonly PricedPortfolio[], typed: string): PricedPortfolio | null {
  const query = typed.trim().toLowerCase().replace(/\s+/g, "-");
  if (query === "") return null;
  const exact = portfolios.find((portfolio) => portfolio.id === query || portfolio.name.toLowerCase().replace(/\s+/g, "-") === query);
  if (exact !== undefined) return exact;
  const starts = portfolios.filter((portfolio) => portfolio.id.startsWith(query));
  return starts.length === 1 ? starts[0] : null;
}

export function renderInvestList(input: InvestInput, appUrl: string): View {
  if (input.portfolios.length === 0) return { html: "<b>Intelligent Portfolios</b>\n\nThe portfolios could not be read just now." };
  const sections = CATEGORY_ORDER.map((category) => {
    const rows = input.portfolios
      .filter((portfolio) => portfolio.category === category)
      .map((portfolio) => {
        const move = weightedMove(portfolio);
        const line =
          `<b>${esc(portfolio.name)}</b> · ${RISK_LABEL[portfolio.risk]} · 24h ${signedPct(move.pct)}${coverage(move)} · from ${usd(minimumInvestmentUsd(portfolio), 0)}\n` +
          `${esc(portfolio.summary)}\n<code>/invest ${esc(portfolio.id)}</code>`;
        if (input.held === null) return line;
        const report = driftOf(portfolio, input.held[portfolio.id] ?? {});
        if (!report.held) return line;
        return `${line}\nYou hold ${report.totalUsd === null ? "an amount that cannot be priced right now" : usd(report.totalUsd)} · ${report.outOfBand ? "drifted from its targets" : "on target"}`;
      });
    return rows.length === 0 ? null : `<b>${CATEGORY_LABEL[category]}</b>\n\n${rows.join("\n\n")}`;
  }).filter((section): section is string => section !== null);

  return {
    html: [
      "<b>Intelligent Portfolios</b> — model portfolios you buy into your own wallet",
      ...sections,
      input.heldNote === null ? null : `<i>${esc(input.heldNote)}</i>`,
      input.pricing === null ? null : `<i>${esc(input.pricing)}</i>`,
      `<i>${esc(NOT_ADVICE_NOTE)}</i>`,
    ]
      .filter((part): part is string => part !== null)
      .join("\n\n"),
    buttons: openIn(appUrl, "/invest"),
  };
}

export function renderInvestPortfolio(portfolio: PricedPortfolio, input: InvestInput, appUrl: string): View {
  const units = input.held?.[portfolio.id] ?? null;
  const report = driftOf(portfolio, units ?? {});
  const mine = units !== null && report.held;
  const holdings = report.rows.map((row) => {
    const market = `${row.priceUsd === null ? "—" : formatPriceUsd(row.priceUsd)} · 24h ${signedPct(row.change24hPct)}`;
    const own = !mine
      ? ""
      : `\n  You hold ${row.units.toLocaleString("en-US", { maximumFractionDigits: 6 })}` +
        (row.valueUsd === null ? "" : ` · ${usd(row.valueUsd)}`) +
        (row.currentBps === null ? "" : ` · ${pctOfWeight(Math.round(row.currentBps))} of yours`) +
        (row.outOfBand ? " · <b>drifted</b>" : "");
    return `<b>${esc(row.ticker)}</b> ${esc(row.name)} · target ${pctOfWeight(row.targetBps)} · ${market}\n  <i>${esc(row.role)}</i>${own}`;
  });
  const move = weightedMove(portfolio);

  return {
    html: [
      `<b>${esc(portfolio.name)}</b> · ${CATEGORY_LABEL[portfolio.category]} · ${RISK_LABEL[portfolio.risk]}`,
      `${esc(portfolio.summary)}\n${portfolio.thesis.map((line) => `· ${esc(line)}`).join("\n")}`,
      `24h ${signedPct(move.pct)}${coverage(move)}, weighted by target · from ${usd(minimumInvestmentUsd(portfolio), 0)} · weights reviewed ${esc(portfolio.reviewedOn)}`,
      `<b>Holdings</b>\n${holdings.join("\n")}`,
      mine
        ? `<b>Yours</b> ${report.totalUsd === null ? `cannot be valued: no price for ${esc(report.unpriced.join(", "))}` : usd(report.totalUsd)} · ${report.outOfBand ? "drifted — Elyra shows the trades that bring it back, for you to sign" : "on target"}`
        : null,
      input.heldNote === null ? null : `<i>${esc(input.heldNote)}</i>`,
      HOW_IT_WORKS.map((line) => `· ${esc(line)}`).join("\n"),
      portfolio.category === "income" ? `<i>${esc(INCOME_NOTE)}</i>` : null,
      `<i>${esc(ELIGIBILITY_NOTE)}</i>`,
      `<i>${esc(NOT_ADVICE_NOTE)}</i>`,
    ]
      .filter((part): part is string => part !== null)
      .join("\n\n"),
    buttons: openIn(appUrl, `/invest/${portfolio.id}`, mine ? "Review or rebalance in Elyra" : "Buy in Elyra"),
  };
}
