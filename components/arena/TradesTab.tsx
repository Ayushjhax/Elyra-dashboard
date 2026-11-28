"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MarketOptions } from "@/components/automation/MarketOptions";
import { Card, Done, Label, Problem, TabTitle, field } from "@/components/arena/parts";
import { InfoTip } from "@/components/shell/RouteDrawer";
import { Button } from "@/components/ui/Button";
import { LABEL_TEXT, REVIEW_LABELS, type ReviewLabel } from "@/lib/arena/review";
import type { ArenaResponse, ReviewView } from "@/lib/arena/types";
import type { TradeView } from "@/lib/autotrade/types";
import { useAutomation, type AutomationFeed } from "@/lib/autotrade/useAutomation";
import { validateMarketOrder } from "@/lib/autotrade/orders";
import { LIMITS, marketFor } from "@/lib/autotrade/rules";
import { PAPER_FEE_PCT, PAPER_SLIPPAGE_PCT, plannedRatio, ratioText, roundTripCostUsd } from "@/lib/arena/ticket";
import { formatPriceUsd, formatRelativeTime, formatUsd } from "@/lib/format";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   Take trades — on paper, with a plan, and get every one reviewed.

   The ticket here only ever sends paper: it posts to the same hand-trade
   route as Automation (`/api/automation/trade`), with mode "paper" fixed, so
   the same limits and the same account gate apply and no order reaches an
   exchange. Every trade must carry its plan — a take-profit and a stop —
   because the review judges how it was played against that plan, not how
   much it made. Nothing here rewards trading more, bigger or with more
   leverage: there is no PnL ladder, and size does not change a review's
   label (it is measured in R, the planned risk).
--------------------------------------------------------------------------- */

const marketLabel = (coin: string) => marketFor(coin)?.label ?? coin;

function PaperTicket({ feed }: { feed: AutomationFeed }) {
  const t = useT();
  const id = useId();
  const [form, setForm] = useState({ coin: "BTC", sizeUsd: "1000", leverage: "1", takeProfitPct: "4", stopLossPct: "2" });
  const [busy, setBusy] = useState<"long" | "short" | null>(null);
  const sending = useRef(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));
  const number = (text: string) => (text.trim() === "" ? Number.NaN : Number(text.replace(/[$,\s×x]/gi, "")));
  const tp = number(form.takeProfitPct);
  const sl = number(form.stopLossPct);
  const size = number(form.sizeUsd);
  const ratio = plannedRatio(tp, sl);
  const cost = roundTripCostUsd(size);

  const trade = (side: "long" | "short") => {
    if (sending.current) return;
    /* The trade route's own check, in the reader's words, before anything is sent. */
    const checked = validateMarketOrder({ coin: form.coin, side, sizeUsd: size, leverage: number(form.leverage), takeProfitPct: tp, stopLossPct: sl, mode: "paper" }, t);
    if ("error" in checked) {
      setDone(null);
      return setProblem(checked.error);
    }
    sending.current = true;
    setBusy(side);
    setProblem(null);
    setDone(null);
    void feed
      /* Arena is paper only: mode is fixed, whatever the account's Live/Paper switch says. */
      .write("/api/automation/trade", "POST", { ...checked.order, mode: "paper" })
      .then((result) => {
        setProblem(result.error);
        if (result.error === null) {
          const market = marketLabel(form.coin);
          setDone(
            side === "long"
              ? t("Paper long {market} is open. It closes at its target or its stop, or when you close it; then it is reviewed.", { market })
              : t("Paper short {market} is open. It closes at its target or its stop, or when you close it; then it is reviewed.", { market }),
          );
        }
      })
      .finally(() => {
        sending.current = false;
        setBusy(null);
      });
  };

  const input = (key: "takeProfitPct" | "stopLossPct" | "sizeUsd" | "leverage", label: string, suffix: string | null, prefix: string | null = null) => (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={`${id}-${key}`}>{label}</Label>
      <span className="relative">
        {prefix !== null && (
          <span aria-hidden className="type-data pointer-events-none absolute inset-y-0 left-3 flex items-center text-text-muted">
            {prefix}
          </span>
        )}
        <input
          id={`${id}-${key}`}
          inputMode={key === "leverage" ? "numeric" : "decimal"}
          autoComplete="off"
          className={cn(field, prefix !== null && "pl-7", suffix !== null && "pr-8")}
          value={form[key]}
          onChange={set(key)}
        />
        {suffix !== null && (
          <span aria-hidden className="type-data-sm pointer-events-none absolute inset-y-0 right-3 flex items-center text-text-muted">
            {suffix}
          </span>
        )}
      </span>
    </div>
  );

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        /* Enter in a field opens nothing: a side is chosen only by its button. */
        event.preventDefault();
      }}
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-coin`}>{t("Market")}</Label>
        <select id={`${id}-coin`} className={field} value={form.coin} onChange={set("coin")}>
          <MarketOptions />
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3 @max-[22rem]:grid-cols-1">
        {input("takeProfitPct", t("Target (%)"), "%")}
        {input("stopLossPct", t("Stop (%)"), "%")}
        {input("sizeUsd", t("Paper size ($)"), null, "$")}
        {input("leverage", t("Leverage (1–{max}x)", { max: LIMITS.maxLeverage }), "×")}
      </div>

      <div className="flex items-center justify-between gap-3 rounded-card border border-border-accent bg-surface-active/40 px-4 py-3" aria-live="polite">
        <span className="type-body text-text-primary">{t("Planned reward / risk")}</span>
        <span className={cn("type-price shrink-0", ratio === null ? "text-text-muted" : "text-accent")}>{ratio === null ? "—" : ratioText(ratio)}</span>
      </div>
      {ratio === null && <p className="type-label text-text-muted">{t("Set a target and a stop within the limits: the plan the review judges.")}</p>}

      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="type-label inline-flex items-center gap-1.5 text-text-secondary">
          {t("Modeled fees and slippage")}
          <InfoTip text={t("The paper engine's own costs: each fill pays slippage against the mid, and each leg pays the taker fee. No order reaches an exchange.")} />
        </span>
        <span className="type-data-sm text-text-secondary">
          {t("Fee {fee}% · Slippage {slippage}% a fill", { fee: PAPER_FEE_PCT, slippage: PAPER_SLIPPAGE_PCT })}
        </span>
      </div>
      {cost !== null && <p className="type-label text-text-muted">{t("About {cost} for a round trip of {size} if the price does not move.", { cost: formatUsd(cost), size: formatUsd(size, { decimals: 0 }) })}</p>}

      <div className="grid grid-cols-2 gap-2">
        <Button variant="accent" className="h-11 disabled:bg-surface-hover" disabled={busy !== null} aria-busy={busy === "long" || undefined} onClick={() => trade("long")}>
          {busy === "long" ? t("Opening") : t("Paper long")}
        </Button>
        <Button variant="quiet" className="h-11" disabled={busy !== null} aria-busy={busy === "short" || undefined} onClick={() => trade("short")}>
          {busy === "short" ? t("Opening") : t("Paper short")}
        </Button>
      </div>
      <Done text={done} />
      <Problem text={problem} />
    </form>
  );
}

function OpenTrade({ trade, feed, now }: { trade: TradeView; feed: AutomationFeed; now: number | null }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <li className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-2">
        <span className="type-data-sm min-w-0 truncate text-text-primary">
          {trade.side === "long"
            ? t("Long {market} at {price}", { market: marketLabel(trade.coin), price: formatPriceUsd(trade.entryPrice) })
            : t("Short {market} at {price}", { market: marketLabel(trade.coin), price: formatPriceUsd(trade.entryPrice) })}
        </span>
        <span className="type-label shrink-0 text-text-muted">{trade.mode === "paper" ? t("Paper") : t("Live")}</span>
      </div>
      <span className="type-label text-text-muted">
        {t("Target {takeProfit} · stop {stopLoss}", { takeProfit: formatPriceUsd(trade.takeProfit), stopLoss: formatPriceUsd(trade.stopLoss) })}
        {now !== null && <> · {t("opened {time}", { time: formatRelativeTime(trade.openedAt, now, t.locale) })}</>}
      </span>
      {trade.mode === "paper" && trade.status === "open" && (
        <div>
          <Button
            size="xs"
            variant="quiet"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void feed
                .write(`/api/automation/positions/${trade.id}`, "DELETE")
                .then((result) => setProblem(result.error))
                .finally(() => setBusy(false));
            }}
          >
            {t("Close at the market")}
          </Button>
        </div>
      )}
      <Problem text={problem} />
    </li>
  );
}

const LABEL_TONE: Record<ReviewLabel, string> = {
  brilliant: "border-positive/50 text-positive",
  great: "border-positive/40 text-positive",
  good: "border-border-strong text-text-primary",
  inaccuracy: "border-caution/50 text-caution",
  mistake: "border-negative/40 text-negative",
  blunder: "border-negative/60 text-negative",
};

function ReviewRow({ review, highlighted }: { review: ReviewView; highlighted: boolean }) {
  const t = useT();
  const { facts } = review;
  return (
    <li id={`review-${review.positionId}`} className={cn("flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0", highlighted && "rounded-card bg-surface-hover px-2")}>
      <div className="flex items-center justify-between gap-2">
        <span className="type-data-sm text-text-primary">
          {facts.coin} {facts.side === "long" ? t("long") : t("short")} · {facts.mode === "live" ? t("live") : t("paper")}
        </span>
        <span className={cn("type-label rounded-chip border px-1.5", LABEL_TONE[review.label])}>{t(LABEL_TEXT[review.label])}</span>
      </div>
      <p className="type-body-sm text-text-secondary">{review.coaching}</p>
      <span className="type-label text-text-muted">
        {t("In {entryPrice} · out {exitPrice} · {pnlUsd}", {
          entryPrice: formatPriceUsd(facts.entryPrice),
          exitPrice: formatPriceUsd(facts.exitPrice),
          pnlUsd: formatUsd(facts.pnlUsd, { sign: true }),
        })}
        {facts.rMultiple !== null && <> ({facts.rMultiple.toFixed(1)}R)</>}
        {facts.capture !== null && facts.pnlUsd > 0 && <> {t("· kept {value}% of the best move", { value: Math.round(facts.capture * 100) })}</>}
      </span>
    </li>
  );
}

function Reviews({ data, trade }: { data: ArenaResponse; trade: string | null }) {
  const t = useT();
  const total = REVIEW_LABELS.reduce((sum, label) => sum + data.labelCounts[label], 0);
  const wanted = trade === null ? null : (data.reviews.find((review) => review.positionId === trade) ?? null);
  useEffect(() => {
    if (wanted !== null) document.getElementById(`review-${wanted.positionId}`)?.scrollIntoView({ block: "center" });
  }, [wanted]);
  return (
    <>
      <section aria-labelledby="arena-played" className="flex flex-col gap-3 border-t border-border-subtle pt-4">
        <div className="flex items-center justify-between gap-2">
          <h3 id="arena-played" className="type-h2 text-text-primary">
            {t("How your trades are played")}
          </h3>
          <InfoTip
            text={t(
              "Each closed trade is judged against its own plan: a loss taken at the planned stop is Good; a winner given back is not. The label is computed, never written by the AI.",
            )}
          />
        </div>
        <p className="type-label text-text-secondary">{t("Reviews use the risk you planned, so more size or leverage never improves a grade.")}</p>
        {total === 0 ? (
          <p className="type-body-sm text-text-secondary">{t("No reviews yet. Every closed trade, paper or live, is reviewed within a few minutes.")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {REVIEW_LABELS.map((label) => (
              <li key={label} className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-3">
                <span className="type-body-sm text-text-secondary">{t(LABEL_TEXT[label])}</span>
                <span aria-hidden className="h-2 overflow-hidden rounded-pill bg-surface-hover">
                  <span className="block h-full rounded-pill bg-accent-quiet" style={{ width: `${(data.labelCounts[label] / total) * 100}%` }} />
                </span>
                <span className="type-data text-right text-text-primary">{data.labelCounts[label]}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {trade !== null && wanted === null && (
        <p className="type-label text-text-muted">{t("That trade's review is not written yet — it appears within a few minutes of the trade closing.")}</p>
      )}
      {data.reviews.length > 0 && (
        <Card title={t("Reviews")}>
          <ul className="flex flex-col divide-y divide-border-subtle">
            {data.reviews.map((review) => (
              <ReviewRow key={review.id} review={review} highlighted={review.positionId === trade} />
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

export function TradesTab({ data, trade, now }: { data: ArenaResponse; trade: string | null; now: number | null }) {
  const t = useT();
  const automation = useAutomation();
  const open = (automation.data?.trades ?? []).filter((row) => row.status === "open" || row.status === "opening");
  return (
    <div className="@container flex flex-col gap-4">
      <TabTitle
        title={t("Take a paper trade")}
        right={
          <InfoTip
            text={t(
              "A paper trade fills at Hyperliquid's mid less estimated slippage and fees, and is managed by the five-minute pass like any other. When it closes it gets a review, from Brilliant to Blunder, judged against its own plan.",
            )}
          />
        }
      />
      <PaperTicket feed={automation} />
      <section aria-labelledby="arena-open-trades" className="flex flex-col gap-2 border-t border-border-subtle pt-4">
        <h3 id="arena-open-trades" className="type-h2 text-text-primary">
          {t("Open trades")}
        </h3>
        {automation.loading && automation.data === null ? (
          <p className="type-body-sm text-text-secondary">{t("Reading your trades…")}</p>
        ) : open.length === 0 ? (
          <p className="type-body-sm text-text-secondary">{t("Nothing open. A trade you take above shows here until it closes.")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border-subtle">
            {open.map((row) => (
              <OpenTrade key={row.id} trade={row} feed={automation} now={now} />
            ))}
          </ul>
        )}
        {automation.error !== null && automation.data === null && <Problem text={automation.error} />}
      </section>
      <Reviews data={data} trade={trade} />
    </div>
  );
}
