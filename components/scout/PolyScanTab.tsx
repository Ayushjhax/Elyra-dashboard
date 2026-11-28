"use client";

import { useState } from "react";
import { ArrowRight, Check, Plus, RefreshCw, Repeat, Scale, ShoppingBasket, TrendingUp, Users } from "lucide-react";
import { SkeletonRows } from "@/components/portfolio/primitives";
import { DrawerCard } from "@/components/shell/RouteDrawer";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/scout/parts";
import { formatCompactUsd, formatPriceUsd, formatRelativeTime } from "@/lib/format";
import { useT } from "@/lib/i18n/client";
import { msg } from "@/lib/i18n/translate";
import { useBasketDraft } from "@/lib/poly/basketDraft";
import { BASKET_LIMITS, legStatus, type LegChoice } from "@/lib/poly/basketMath";
import { POLY_CATEGORIES, type PolyCategory, type PolyScanResponse } from "@/lib/poly/types";
import { useScoutFeed } from "@/lib/scout/useScout";
import { useMinute } from "@/lib/useClock";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   Poly scan: Polymarket read three ways — what its most profitable wallets
   hold, what moved most today, and one-winner events whose books do not
   add up to $1. "+ Basket" puts that exact outcome in the paper basket
   draft (lib/poly/basketDraft.ts), which outlives a switch of tab; the
   basket itself is made, on paper, in Poly baskets.
--------------------------------------------------------------------------- */

const CATEGORY_LABEL: Record<PolyCategory, string> = {
  overall: msg("All"),
  politics: msg("Politics"),
  crypto: msg("Crypto"),
  sports: msg("Sports"),
};

const cents = (price: number) => `${(price * 100).toFixed(price < 0.1 || price > 0.9 ? 1 : 0)}¢`;
const marketUrl = (eventSlug: string | null, slug: string | null) =>
  eventSlug !== null ? `https://polymarket.com/event/${eventSlug}` : slug !== null ? `https://polymarket.com/market/${slug}` : null;

/** The market's question, linked to Polymarket when it has an address. A long question wraps; it is never cut. */
function Question({ text, url }: { text: string; url: string | null }) {
  const className = "type-body-sm min-w-0 font-medium text-pretty text-text-primary";
  if (url === null) return <span className={className}>{text}</span>;
  return (
    <a href={url} target="_blank" rel="noreferrer noopener" className={cn(className, "hover:underline pointer-coarse:-my-1 pointer-coarse:py-1")}>
      {text}
    </a>
  );
}

/** Figures in one line, parted by thin rules, wrapping on a narrow drawer. Each carries its own label. */
function Figures({ items, label }: { items: readonly React.ReactNode[]; label: string }) {
  return (
    <ul aria-label={label} className="type-data-sm flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums text-text-secondary [&>li+li]:border-l [&>li+li]:border-border-subtle [&>li+li]:pl-2">
      {items.map((item, index) => (
        <li key={index} className="whitespace-nowrap">
          {item}
        </li>
      ))}
    </ul>
  );
}

/**
 * "+ Basket" for one outcome. Pressed, it shows "In basket" in the
 * primary fill; on an outcome whose market already has a pick it swaps
 * the two; once the draft holds the most markets a basket takes, it is
 * off, and the draft line above the cards says why.
 */
function AddButton({ leg }: { leg: LegChoice }) {
  const t = useT();
  const status = useBasketDraft((state) => legStatus(state.legs, leg));
  const toggle = useBasketDraft((state) => state.toggle);
  const added = status === "added";
  return (
    <Button
      size="sm"
      variant={added ? "accent" : "quiet"}
      onClick={() => toggle(leg)}
      disabled={status === "full"}
      aria-pressed={added}
      aria-label={
        status === "swaps"
          ? t("Swap to {outcome} in the basket: {question}", { outcome: leg.outcome, question: leg.question })
          : t("Add {outcome} to the basket: {question}", { outcome: leg.outcome, question: leg.question })
      }
      className={cn("pointer-coarse:h-10", !added && status !== "full" && "border-border-accent text-accent hover:border-accent")}
    >
      {added ? <Check size={13} aria-hidden /> : status === "swaps" ? <Repeat size={13} aria-hidden /> : <Plus size={13} aria-hidden />}
      {added ? t("In basket") : status === "swaps" ? t("Swap in") : t("Basket")}
    </Button>
  );
}

/** What the draft holds, and the way to it — so a pick made here is visibly kept while the person goes on scanning. */
function DraftLine({ onOpenBaskets }: { onOpenBaskets: () => void }) {
  const t = useT();
  const count = useBasketDraft((state) => state.legs.length);
  if (count === 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-panel border border-border-accent bg-surface-raised px-3 py-2.5">
      <p role="status" className="type-label flex min-w-0 items-center gap-2 text-text-secondary">
        <ShoppingBasket size={15} strokeWidth={1.5} aria-hidden className="shrink-0 text-accent" />
        <span>
          {count === 1
            ? t("1 outcome in your paper basket. Add at least one more.")
            : count >= BASKET_LIMITS.maxLegs
              ? t("{count} outcomes in your paper basket, the most it holds.", { count })
              : t("{count} outcomes in your paper basket.", { count })}
        </span>
      </p>
      <Button size="sm" variant="accent" onClick={onOpenBaskets}>
        {t("Review basket")}
        <ArrowRight size={13} aria-hidden />
      </Button>
    </div>
  );
}

export function PolyScanTab({ onOpenBaskets }: { onOpenBaskets: () => void }) {
  const t = useT();
  const now = useMinute();
  const [category, setCategory] = useState<PolyCategory>("overall");
  const [refreshing, setRefreshing] = useState(false);
  const feed = useScoutFeed<PolyScanResponse>(`/api/poly/scan?category=${category}`);
  const scan = feed.data;
  const waiting = feed.loading && scan === null;

  const refresh = () => {
    setRefreshing(true);
    void feed.refresh().finally(() => setRefreshing(false));
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <label className="flex items-center gap-2">
          <span className="type-label text-text-secondary">{t("Leaderboard")}</span>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value as PolyCategory)}
            className="type-label h-9 min-w-28 rounded-control border border-border-strong bg-surface-base px-2.5 text-text-primary"
          >
            {POLY_CATEGORIES.map((id) => (
              <option key={id} value={id}>
                {t(CATEGORY_LABEL[id])}
              </option>
            ))}
          </select>
        </label>
        <Button size="sm" variant="ghost" onClick={refresh} disabled={refreshing || waiting} aria-busy={refreshing}>
          <RefreshCw size={13} aria-hidden className={cn(refreshing && "animate-spin")} /> {t("Refresh")}
        </Button>
      </div>

      <DraftLine onOpenBaskets={onOpenBaskets} />

      {feed.error !== null && <Notice tone="negative">{feed.error}</Notice>}
      {(scan?.errors ?? []).map((error) => (
        <Notice key={error} tone="caution">
          {error}
        </Notice>
      ))}

      <DrawerCard icon={Users} title={t("Polymarket smart money")}>
        <div className="flex flex-col gap-3">
          <p className="type-body-sm text-text-secondary">
            {t("Open positions of Polymarket's most profitable wallets over 30 days, from its own leaderboard. An outcome shows when at least three of them hold it and two thirds of those in the market agree.")}
          </p>
          {scan !== null && scan.wallets.asked > 0 && (
            <p className="type-label text-text-muted">
              {t("{read} of {asked} wallets read", { read: scan.wallets.read, asked: scan.wallets.asked })}
              {` · ${t("30-day leaderboard")}`}
              {now !== null && ` · ${t("updated {when}", { when: formatRelativeTime(scan.at, now, t.locale) })}`}
            </p>
          )}
          {waiting ? (
            <SkeletonRows rows={5} />
          ) : scan !== null && scan.read?.smartMoney === false ? (
            <p className="type-body-sm text-text-secondary">{t("Could not be read just now.")}</p>
          ) : (scan?.smartMoney ?? []).length === 0 ? (
            <p className="type-body-sm text-text-secondary">{t("The top wallets do not agree on any open outcome right now.")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border-subtle border-t border-border-subtle">
              {scan?.smartMoney.map((entry) => (
                <li key={entry.tokenId} className="flex flex-col gap-1.5 py-3 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <Question text={entry.title} url={marketUrl(entry.eventSlug, entry.slug)} />
                      <span className="type-body-sm font-semibold text-accent">{entry.outcome}</span>
                    </div>
                    <AddButton leg={{ conditionId: entry.conditionId, tokenId: entry.tokenId, outcome: entry.outcome, question: entry.title, slug: entry.slug, eventSlug: entry.eventSlug }} />
                  </div>
                  <Figures
                    label={t("Top wallets")}
                    items={[
                      entry.wallets === 1 ? t("1 wallet for") : t("{count} wallets for", { count: entry.wallets }),
                      t("{count} against", { count: entry.against }),
                      t("{value} held", { value: formatCompactUsd(entry.valueUsd) }),
                    ]}
                  />
                  <p className="type-data-sm flex flex-wrap items-center gap-x-1.5 tabular-nums text-text-secondary">
                    <span>{t("Entry ≈{price}", { price: cents(entry.avgEntry) })}</span>
                    <ArrowRight size={12} aria-hidden className="text-text-muted" />
                    <span className="text-text-primary">{t("Now {price}", { price: cents(entry.price) })}</span>
                  </p>
                </li>
              ))}
            </ul>
          )}
          <p className="type-label text-text-muted">{t("Entry is the top wallets' average price, weighted by what each holds.")}</p>
        </div>
      </DrawerCard>

      <DrawerCard icon={TrendingUp} title={t("Biggest moves today")}>
        {waiting ? (
          <SkeletonRows rows={4} />
        ) : scan !== null && scan.read?.markets === false ? (
          <p className="type-body-sm text-text-secondary">{t("Could not be read just now.")}</p>
        ) : (scan?.movers ?? []).length === 0 ? (
          <p className="type-body-sm text-text-secondary">{t("No liquid market moved four points or more today.")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border-subtle">
            {scan?.movers.map(({ market, changePts }) => {
              const outcome = market.outcomes[0] ?? "Yes";
              const change = `${changePts > 0 ? "+" : ""}${changePts.toFixed(1)}`;
              return (
                <li key={market.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <Question text={market.question} url={marketUrl(market.eventSlug, market.slug)} />
                      <span className="type-body-sm font-semibold text-accent">{outcome}</span>
                    </div>
                    {market.tokenIds[0] !== undefined && (
                      <AddButton leg={{ conditionId: market.conditionId, tokenId: market.tokenIds[0], outcome, question: market.question, slug: market.slug, eventSlug: market.eventSlug }} />
                    )}
                  </div>
                  <Figures
                    label={t("Today")}
                    items={[
                      <span key="change" className={changePts > 0 ? "text-positive" : "text-negative"}>
                        {t("{change} points today", { change })}
                      </span>,
                      t("Now {price}", { price: Number.isFinite(market.prices[0]) ? cents(market.prices[0]) : "—" }),
                      t("{volume} traded today", { volume: formatCompactUsd(market.volume24h) }),
                    ]}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </DrawerCard>

      <DrawerCard icon={Scale} title={t("Books that do not add up")}>
        <div className="flex flex-col gap-3">
          <p className="type-body-sm text-text-secondary">
            {t("In an event with exactly one winner, buying YES on every outcome should cost about $1. Under $1 at the asks, or over $1 at the bids, is a gap. Before fees and before depth: the best quote may hold only a few shares.")}
          </p>
          {waiting ? (
            <SkeletonRows rows={3} />
          ) : scan !== null && scan.read?.events === false ? (
            <p className="type-body-sm text-text-secondary">{t("Could not be read just now.")}</p>
          ) : (scan?.bookSums ?? []).length === 0 ? (
            <p className="type-body-sm text-text-secondary">{t("Every busy one-winner event adds up to within half a point.")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border-subtle border-t border-border-subtle">
              {scan?.bookSums.map((sum) => (
                <li key={sum.eventSlug} className="flex flex-col gap-1 py-3 last:pb-0">
                  <Question text={sum.title} url={`https://polymarket.com/event/${sum.eventSlug}`} />
                  <Figures
                    label={t("The book")}
                    items={[
                      t("{count} outcomes", { count: sum.outcomes }),
                      t("Asks sum to {price}", { price: formatPriceUsd(sum.askSum) }),
                      t("Bids sum to {price}", { price: formatPriceUsd(sum.bidSum) }),
                    ]}
                  />
                  <span className="type-label text-text-primary">
                    {sum.buyGapPts > 0
                      ? t("Every outcome costs {gap} points under $1.", { gap: sum.buyGapPts.toFixed(1) })
                      : t("Every outcome sells for {gap} points over $1.", { gap: sum.sellGapPts.toFixed(1) })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DrawerCard>

      <p className="type-label px-1 text-text-muted">
        {t("Prices are Polymarket's; nothing here is a forecast. Elyra places no Polymarket orders — open a market on Polymarket to trade it, where its own terms and regional limits apply.")}
      </p>
    </>
  );
}
