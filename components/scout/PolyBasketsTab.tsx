"use client";

import { useState } from "react";
import { PackagePlus, ShoppingBasket, Trash2, X } from "lucide-react";
import { SkeletonRows } from "@/components/portfolio/primitives";
import { DrawerCard } from "@/components/shell/RouteDrawer";
import { Button } from "@/components/ui/Button";
import { Notice, SignedPct } from "@/components/scout/parts";
import { formatRelativeTime, formatUsd } from "@/lib/format";
import { useT } from "@/lib/i18n/client";
import { useBasketDraft } from "@/lib/poly/basketDraft";
import { BASKET_LIMITS, basketFormProblem, stakeOf } from "@/lib/poly/basketMath";
import type { BasketsResponse, BasketView } from "@/lib/poly/types";
import { useScoutFeed, type ScoutFeed } from "@/lib/scout/useScout";
import { useMinute } from "@/lib/useClock";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   Poly baskets: Polymarket outcomes held together on paper. Each leg is
   bought at the order book walked for its share of the stake and valued at
   what its shares would sell for into the bids now; a resolved leg pays $1
   a share or nothing. Elyra places no Polymarket orders.

   The draft — the outcomes picked in Poly scan, the name and the stake —
   lives in lib/poly/basketDraft.ts, so leaving this tab to pick another
   outcome keeps all of it.
--------------------------------------------------------------------------- */

const usd = (value: number | null) => (value === null ? "—" : formatUsd(value));
const FIELD = "type-body-sm h-9 w-full rounded-control border border-border-strong bg-surface-base px-2.5 text-text-primary placeholder:text-text-muted";

function Builder({ feed, baskets, onScan, onMade }: { feed: ScoutFeed<BasketsResponse>; baskets: number; onScan: () => void; onMade: (name: string) => void }) {
  const t = useT();
  const legs = useBasketDraft((state) => state.legs);
  const name = useBasketDraft((state) => state.name);
  const stakeText = useBasketDraft((state) => state.stakeText);
  const remove = useBasketDraft((state) => state.remove);
  const setName = useBasketDraft((state) => state.setName);
  const setStakeText = useBasketDraft((state) => state.setStakeText);
  const clear = useBasketDraft((state) => state.clear);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const problem = basketFormProblem({ legs: legs.length, stakeText, baskets });
  const stake = stakeOf(stakeText);

  const make = async () => {
    if (problem !== null || stake === null) return;
    setSaving(true);
    setError(null);
    const title = name.trim() === "" ? t("My basket") : name.trim();
    const result = await feed.write("/api/poly/baskets", "POST", { name: title, stakeUsd: stake, legs });
    setSaving(false);
    if (result.error !== null) setError(result.error);
    else {
      clear();
      onMade(title);
    }
  };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void make();
      }}
    >
      <ul aria-label={t("Outcomes in the basket")} className="flex flex-col divide-y divide-border-subtle">
        {legs.map((leg) => (
          <li key={leg.tokenId} className="flex items-start justify-between gap-2 py-2 first:pt-0 last:pb-0">
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="type-body-sm text-pretty text-text-primary">{leg.question}</span>
              <span className="type-label font-semibold text-accent">{leg.outcome}</span>
            </span>
            <Button size="icon" variant="ghost" onClick={() => remove(leg.tokenId)} aria-label={t("Remove {outcome} from the basket: {question}", { outcome: leg.outcome, question: leg.question })}>
              <X size={14} aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
      <div>
        <Button size="sm" variant="ghost" onClick={onScan} className="-ml-2.5">
          {t("Add outcomes in Poly scan")}
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-2 @[22rem]:grid-cols-2">
        <label className="flex min-w-0 flex-col gap-1">
          <span className="type-label text-text-secondary">{t("Name")}</span>
          <input value={name} maxLength={BASKET_LIMITS.maxName} onChange={(event) => setName(event.target.value)} placeholder={t("My basket")} className={FIELD} />
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="type-label text-text-secondary">{t("Paper stake (USD)")}</span>
          <input
            inputMode="decimal"
            value={stakeText}
            onChange={(event) => setStakeText(event.target.value)}
            aria-invalid={problem?.kind === "stake"}
            aria-describedby="basket-form-note"
            className={cn(FIELD, "tabular-nums", problem?.kind === "stake" && "border-negative")}
          />
        </label>
      </div>
      <p id="basket-form-note" className={cn("type-label", problem === null ? "text-text-muted" : "text-caution")}>
        {problem === null
          ? t("The stake is split evenly; each leg is bought at the order book walked for its share, not the midpoint.")
          : problem.kind === "full"
            ? t("You keep {count} baskets, the most there can be. Delete one to make another.", { count: BASKET_LIMITS.maxBaskets })
            : problem.kind === "legs"
              ? problem.have < BASKET_LIMITS.minLegs
                ? t("A basket holds at least {count} outcomes. Add another in Poly scan.", { count: BASKET_LIMITS.minLegs })
                : t("A basket holds at most {count} outcomes.", { count: BASKET_LIMITS.maxLegs })
              : t("Stake between {min} and {max} of paper money.", { min: formatUsd(BASKET_LIMITS.minStakeUsd, { decimals: 0 }), max: formatUsd(BASKET_LIMITS.maxStakeUsd, { decimals: 0 }) })}
      </p>
      {error !== null && <Notice tone="negative">{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="accent" disabled={saving || problem !== null || !feed.signedIn} aria-busy={saving}>
          <PackagePlus size={14} aria-hidden /> {saving ? t("Making the basket") : t("Make paper basket")}
        </Button>
        <Button variant="ghost" onClick={clear} disabled={saving}>
          {t("Clear")}
        </Button>
      </div>
    </form>
  );
}

function BasketCard({ basket, feed, now }: { basket: BasketView; feed: ScoutFeed<BasketsResponse>; now: number | null }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  return (
    <article aria-label={basket.name} className="flex flex-col gap-2.5 rounded-card border border-border-subtle bg-surface-base p-3">
      <header className="flex items-baseline justify-between gap-2">
        <h3 className="type-body-sm min-w-0 font-semibold text-pretty text-text-primary">{basket.name}</h3>
        {now !== null && <span className="type-label shrink-0 text-text-muted">{formatRelativeTime(basket.createdAt, now, t.locale)}</span>}
      </header>
      <dl className="grid grid-cols-3 divide-x divide-border-subtle">
        <div className="flex min-w-0 flex-col gap-0.5 pr-2">
          <dt className="type-label text-text-muted">{t("Cost")}</dt>
          <dd className="type-data-sm tabular-nums text-text-primary">{usd(basket.costUsd)}</dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5 px-2">
          <dt className="type-label text-text-muted">{t("Worth at the bids")}</dt>
          <dd className="type-data-sm tabular-nums text-text-primary">{usd(basket.valueUsd)}</dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5 pl-2">
          <dt className="type-label text-text-muted">{t("Change since made")}</dt>
          <dd>
            <SignedPct value={basket.pnlPct} />
          </dd>
        </div>
      </dl>
      <p className="type-label text-text-muted">
        {t("{settled} of {legs} outcomes settled", { settled: basket.settledLegs, legs: basket.legs.length })}
        {basket.valueUsd === null && ` · ${t("A book did not answer, so the total is not shown.")}`}
      </p>
      <ul className="flex flex-col divide-y divide-border-subtle border-t border-border-subtle">
        {basket.legs.map((leg) => (
          <li key={leg.id} className="flex flex-col gap-0.5 py-2 last:pb-0">
            <span className="type-label text-pretty text-text-primary">{leg.question}</span>
            <span className="type-label text-text-secondary">
              <span className="font-semibold text-accent">{leg.outcome}</span>
              {" · "}
              <span className="tabular-nums">
                {t("{shares} shares at {entry}¢ · cost {cost} · worth {value}", {
                  shares: leg.shares.toFixed(2),
                  entry: (leg.entryPrice * 100).toFixed(1),
                  cost: usd(leg.costUsd),
                  value: usd(leg.valueUsd),
                })}
              </span>
              {leg.settled !== null && <span className={cn("ml-1", leg.settled === 1 ? "text-positive" : "text-negative")}>{leg.settled === 1 ? t("· Won") : t("· Lost")}</span>}
            </span>
          </li>
        ))}
      </ul>
      <div>
        <Button
          size="sm"
          variant="ghost"
          className="-ml-2.5"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void feed.write(`/api/poly/baskets/${basket.id}`, "DELETE").finally(() => setBusy(false));
          }}
          aria-label={t("Delete {name}", { name: basket.name })}
        >
          <Trash2 size={12} aria-hidden /> {t("Delete")}
        </Button>
      </div>
    </article>
  );
}

export function PolyBasketsTab({ onOpenScan }: { onOpenScan: () => void }) {
  const t = useT();
  const now = useMinute();
  const feed = useScoutFeed<BasketsResponse>("/api/poly/baskets", { needsAuth: true });
  const drafting = useBasketDraft((state) => state.legs.length > 0);
  const [made, setMade] = useState<string | null>(null);

  if (feed.ready && !feed.signedIn) return <Notice>{t("Sign in to keep paper baskets.")}</Notice>;

  const baskets = feed.data?.baskets ?? [];
  const loading = feed.loading && feed.data === null;
  const unread = feed.error !== null || Boolean(feed.data?.error);
  /* An empty account, read and found empty: one card, one way forward. */
  const empty = !drafting && !loading && !unread && baskets.length === 0;

  return (
    <>
      {drafting && (
        <DrawerCard icon={PackagePlus} title={t("New paper basket")}>
          <Builder
            feed={feed}
            baskets={baskets.length}
            onScan={onOpenScan}
            onMade={(name) => setMade(name)}
          />
        </DrawerCard>
      )}

      {empty ? (
        <DrawerCard icon={ShoppingBasket} title={t("Your paper baskets")}>
          <div className="flex flex-col items-start gap-3">
            {made !== null && <p role="status" className="type-label text-positive">{t("{name} is made, on paper.", { name: made })}</p>}
            <p className="type-body-sm text-text-secondary">{t("Choose outcomes in Poly scan to build your first paper basket.")}</p>
            <Button variant="accent" onClick={onOpenScan}>
              {t("Open Poly scan")}
            </Button>
          </div>
        </DrawerCard>
      ) : (
        (!drafting || baskets.length > 0 || unread) && (
          <DrawerCard
            icon={ShoppingBasket}
            title={t("Your paper baskets")}
            right={
              !drafting && baskets.length > 0 && baskets.length < BASKET_LIMITS.maxBaskets ? (
                <Button size="sm" variant="ghost" onClick={onOpenScan}>
                  {t("New basket")}
                </Button>
              ) : undefined
            }
          >
            <div className="flex flex-col gap-2">
              {made !== null && <p role="status" className="type-label text-positive">{t("{name} is made, on paper.", { name: made })}</p>}
              {feed.error !== null ? (
                <Notice tone="negative">{feed.error}</Notice>
              ) : feed.data?.error ? (
                <Notice tone="caution">{feed.data.error}</Notice>
              ) : loading ? (
                <SkeletonRows rows={3} />
              ) : (
                baskets.map((basket) => <BasketCard key={basket.id} basket={basket} feed={feed} now={now} />)
              )}
            </div>
          </DrawerCard>
        )
      )}

      <p className="type-label border-t border-border-subtle px-1 pt-3 text-text-muted">
        {t("Paper only: Elyra places no Polymarket orders. Values use the bids available to sell into, so thin liquidity can put the value below the midpoint.")}
      </p>
    </>
  );
}
