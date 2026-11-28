"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, Copy, ExternalLink, Flame, Radio, Sprout, Sunrise } from "lucide-react";
import { SkeletonRows } from "@/components/portfolio/primitives";
import { DrawerCard, Tip } from "@/components/shell/RouteDrawer";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { briefingDate, briefingText, itemText } from "@/lib/briefing/format";
import type { BriefingExtras, BriefingItem, BriefingResponse, BriefingSignal } from "@/lib/briefing/types";
import { useCopy } from "@/lib/clipboard";
import { formatCompactUsd, formatPriceUsd } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n/client";
import { intlLocale } from "@/lib/i18n/locales";
import type { Translator } from "@/lib/i18n/translate";
import { useElyraStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   The Daily Briefing: ten developments, numbered, each with its token, what
   happened and the source to read it at; then "And more" — the day's
   movers, stablecoin yields and signals as they stood at publication.

   One edition at a time, named by its date. The edition is in the address
   (`?day=`) — the same link the copied text carries — so the arrows step
   through the archive by replacing it, and a link to a day with no edition
   says so and shows the latest rather than failing.

   Numbers are drawn in the brand's figures. The keycap emoji of a posted
   digest are in the copied text only (lib/briefing/format.ts). A ticker the
   chart can show opens on it.
--------------------------------------------------------------------------- */

const DAY = /^\d{4}-\d{2}-\d{2}$/;

interface State {
  data: BriefingResponse | null;
  /** The day `data` answers — null for "the latest" — so a step to another day reads as pending, not as that day. */
  answers: string | null;
  loading: boolean;
  failed: boolean;
}

function useBriefing(day: string | null): State & { pending: boolean; reload: () => void } {
  const [state, setState] = useState<State>({ data: null, answers: null, loading: true, failed: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    fetch(day === null ? "/api/briefing" : `/api/briefing?day=${encodeURIComponent(day)}`)
      .then(async (response) => (await response.json()) as BriefingResponse)
      .then((data) => {
        if (!cancelled) setState({ data, answers: day, loading: false, failed: false });
      })
      .catch(() => {
        if (!cancelled) setState((current) => ({ ...current, answers: day, loading: false, failed: true }));
      });
    return () => {
      cancelled = true;
    };
  }, [day, attempt]);
  return { ...state, pending: state.answers !== day, reload: useCallback(() => setAttempt((value) => value + 1), []) };
}

/** A signal's code-written title in the reader's language. */
function signalLine(signal: BriefingSignal, t: Translator): string {
  const move = /^(\S+) (up|down) ([\d.]+)% over 24h$/.exec(signal.title);
  if (move) return move[2] === "up" ? t("{symbol} up {pct}% over 24h", { symbol: move[1], pct: move[3] }) : t("{symbol} down {pct}% over 24h", { symbol: move[1], pct: move[3] });
  const spread = /^(\S+) prices differ by ([\d.]+) bps across venues$/.exec(signal.title);
  if (spread) return t("{symbol} prices differ by {bps} bps across venues", { symbol: spread[1], bps: spread[2] });
  const funding = /^(\S+) funding at (-?[\d.]+)% annualised$/.exec(signal.title);
  if (funding) return t("{symbol} funding at {pct}% annualised", { symbol: funding[1], pct: funding[2] });
  return signal.title;
}

function ItemRow({ item, index }: { item: BriefingItem; index: number }) {
  const t = useT();
  const locale = useLocale();
  const setSelectedAssetId = useElyraStore((state) => state.setSelectedAssetId);
  const { headline, body } = itemText(item, locale);

  return (
    <li className="flex gap-3 border-b border-border-subtle py-3.5 first:pt-1 last:border-b-0 last:pb-1">
      <span
        aria-hidden
        className="type-data grid size-7 shrink-0 place-items-center rounded-control border border-border-subtle bg-surface-raised tabular-nums text-accent"
      >
        {index + 1}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="type-body font-medium text-text-primary">
          {item.ticker !== null && item.assetId !== null && (
            <>
              <button
                type="button"
                onClick={() => setSelectedAssetId(item.assetId as number)}
                title={t("Show {symbol} on the chart", { symbol: item.ticker })}
                className="type-data rounded-chip text-accent underline-offset-2 hover:underline"
              >
                ${item.ticker}
              </button>
              {locale === "zh-CN" ? "：" : ": "}
            </>
          )}
          {headline}
        </h3>
        <p className="type-body-sm mt-1 text-text-secondary">{body}</p>
        <p className="type-label mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-text-muted">
          <span className="sr-only">{t("Sources:")}</span>
          {item.sources.map((source) => (
            <a
              key={source.url}
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-text-secondary underline-offset-2 hover:text-text-primary hover:underline"
            >
              {source.name}
              <ExternalLink size={11} strokeWidth={1.5} aria-hidden />
              <span className="sr-only">{t("(opens in a new tab)")}</span>
            </a>
          ))}
          {item.writtenBy === "source" && <span>{t("In the source's own words")}</span>}
        </p>
      </div>
    </li>
  );
}

function Mover({ symbol, changePct, priceUsd }: { symbol: string; changePct: number; priceUsd: number }) {
  return (
    <li className="flex items-baseline justify-between gap-3 py-1">
      <span className="type-data text-text-primary">{symbol}</span>
      <span className="type-data-sm text-text-muted">{formatPriceUsd(priceUsd)}</span>
      <span className={cn("type-data ml-auto tabular-nums", changePct >= 0 ? "text-positive" : "text-negative")}>
        {changePct >= 0 ? "+" : ""}
        {changePct.toFixed(2)}%
      </span>
    </li>
  );
}

function AndMore({ extras }: { extras: BriefingExtras }) {
  const t = useT();
  const empty = extras.gainers.length + extras.losers.length + extras.yields.length + extras.signals.length === 0;
  if (empty) return null;

  return (
    <DrawerCard icon={Sunrise} title={t("And more")}>
      <div className="grid grid-cols-1 gap-4 @[44rem]:grid-cols-3">
        <section aria-labelledby="briefing-movers" className="min-w-0">
          <h3 id="briefing-movers" className="type-eyebrow flex items-center gap-1.5 text-text-muted">
            <Flame size={12} strokeWidth={1.5} aria-hidden />
            {t("Trending token moves")}
          </h3>
          {extras.gainers.length + extras.losers.length === 0 ? (
            <p className="type-body-sm mt-2 text-text-muted">{t("Hyperliquid did not answer at publication.")}</p>
          ) : (
            <ul className="mt-1.5 flex flex-col">
              {[...extras.gainers, ...extras.losers].map((mover) => (
                <Mover key={mover.symbol} {...mover} />
              ))}
            </ul>
          )}
          <p className="type-label mt-1 text-text-muted">{t("Hyperliquid perps over $1M of volume, past 24 hours.")}</p>
        </section>

        <section aria-labelledby="briefing-yields" className="min-w-0">
          <h3 id="briefing-yields" className="type-eyebrow flex items-center gap-1.5 text-text-muted">
            <Sprout size={12} strokeWidth={1.5} aria-hidden />
            {t("On-chain opportunities")}
          </h3>
          {extras.yields.length === 0 ? (
            <p className="type-body-sm mt-2 text-text-muted">{t("Kamino did not answer at publication.")}</p>
          ) : (
            <ul className="mt-1.5 flex flex-col">
              {extras.yields.map((vault) => (
                <li key={vault.name} className="flex items-baseline justify-between gap-3 py-1">
                  <span className="min-w-0 truncate">
                    <span className="type-body-sm text-text-primary">{vault.name}</span>
                    {vault.tvlUsd !== null && (
                      <span className="type-label text-text-muted"> · {t("{tvl} deposited", { tvl: formatCompactUsd(vault.tvlUsd) })}</span>
                    )}
                  </span>
                  <span className="type-data shrink-0 tabular-nums text-positive">{t("{apy}% APY", { apy: vault.apyPct.toFixed(2) })}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="type-label mt-1 text-text-muted">{t("Kamino stablecoin vaults over $1M. Rates move; they are not a promise.")}</p>
        </section>

        <section aria-labelledby="briefing-signals" className="min-w-0">
          <h3 id="briefing-signals" className="type-eyebrow flex items-center gap-1.5 text-text-muted">
            <Radio size={12} strokeWidth={1.5} aria-hidden />
            {t("Market signals")}
          </h3>
          {extras.signals.length === 0 ? (
            <p className="type-body-sm mt-2 text-text-muted">{t("Nothing on BTC, ETH or SOL crossed a threshold.")}</p>
          ) : (
            <ul className="mt-1.5 flex flex-col">
              {extras.signals.map((signal) => (
                <li key={`${signal.symbol}-${signal.title}`} className="flex items-baseline justify-between gap-3 py-1">
                  <span
                    className={cn(
                      "type-body-sm min-w-0",
                      signal.direction === "positive" ? "text-positive" : signal.direction === "negative" ? "text-negative" : "text-text-primary",
                    )}
                  >
                    {signalLine(signal, t)}
                  </span>
                  <span className="type-label shrink-0 text-text-muted">{t("{strength} strength", { strength: t(signal.strength) })}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="type-label mt-1 text-text-muted">{t("Observations, not recommendations.")}</p>
        </section>
      </div>
    </DrawerCard>
  );
}

/** One step through the archive. Never `disabled`: a disabled button takes no focus, so its tooltip — why it is off — could not be read. */
function StepButton({ label, off, onClick, children }: { label: string; off: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tip label={label}>
      <button
        type="button"
        aria-label={label}
        aria-disabled={off || undefined}
        onClick={off ? undefined : onClick}
        className={cn(
          "grid size-9 place-items-center rounded-control border border-border-subtle",
          "transition-colors duration-[var(--dur-fast)] ease-brand",
          off ? "cursor-default text-text-muted opacity-50" : "text-text-secondary hover:bg-surface-hover hover:text-text-primary",
        )}
      >
        {children}
      </button>
    </Tip>
  );
}

export function BriefingView() {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get("day");
  const { data, loading, failed, pending, reload } = useBriefing(requested);
  const { state: copied, copy } = useCopy();

  const briefing = data?.briefing ?? null;
  const days = data?.days ?? [];
  const at = briefing === null ? -1 : days.indexOf(briefing.day);
  const older = at >= 0 ? (days[at + 1] ?? null) : null;
  const newer = at > 0 ? days[at - 1] : null;
  /* The server answers a day it has no edition for with the latest; say so rather than pass one off as the other. */
  const missing = !pending && requested !== null && briefing !== null && briefing.day !== requested;
  const go = (day: string) => router.replace(`/briefing?day=${day}`, { scroll: false });

  if (loading && data === null) {
    return (
      <DrawerCard icon={Sunrise} title={t("Elyra Daily Briefing")}>
        <SkeletonRows rows={6} />
      </DrawerCard>
    );
  }

  if (failed || (data !== null && data.error !== null && briefing === null)) {
    return (
      <EmptyState
        icon={Sunrise}
        title={t("The briefing could not be read")}
        body={data?.error ? t(data.error) : t("The network did not answer. Try again.")}
        action={
          <Button size="sm" onClick={reload}>
            {t("Try again")}
          </Button>
        }
      />
    );
  }

  if (briefing === null) {
    return (
      <EmptyState
        icon={Sunrise}
        title={t("No briefing yet")}
        body={t("The Daily Briefing is published every day at 08:00 Beijing time (00:00 UTC): ten developments from the last 24 hours, each with its source.")}
      />
    );
  }

  const published = new Date(briefing.publishedAt).toLocaleTimeString(intlLocale(locale), { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  const date = briefingDate(briefing.day, locale);
  const count = briefing.items.length;

  return (
    <>
      {missing && (
        <p role="status" className="type-body-sm rounded-card border border-caution/40 bg-caution-bg px-3 py-2 text-text-primary">
          {DAY.test(requested ?? "")
            ? t("No edition was published for {date}. This is the latest, {shown}.", { date: briefingDate(requested as string, locale), shown: date })
            : t("That link does not name an edition. This is the latest, {shown}.", { shown: date })}
        </p>
      )}

      <section
        aria-labelledby="briefing-edition"
        aria-busy={pending || undefined}
        className={cn(
          "min-w-0 rounded-panel border border-border-subtle bg-surface-raised p-4 @max-[340px]:p-3",
          "transition-opacity duration-[var(--dur-fast)] ease-brand",
          pending && "opacity-60",
        )}
      >
        <header className="flex flex-col gap-2 border-b border-border-subtle pb-3">
          <p className="type-eyebrow flex items-center gap-1.5 text-text-muted">
            <Sunrise size={12} strokeWidth={1.5} aria-hidden className="text-accent" />
            {t("Elyra Daily Briefing")}
          </p>
          <div className="flex items-start gap-3">
            <h2 id="briefing-edition" className="type-h1 min-w-0 flex-1 text-balance text-text-primary">
              {date}
            </h2>
            <nav aria-label={t("Editions")} className="flex shrink-0 gap-1.5">
              <StepButton
                label={older === null ? t("No older edition") : t("Older edition: {date}", { date: briefingDate(older, locale) })}
                off={older === null || pending}
                onClick={() => older !== null && go(older)}
              >
                <ChevronLeft size={16} strokeWidth={1.5} aria-hidden />
              </StepButton>
              <StepButton
                label={newer === null ? t("This is the latest edition") : t("Newer edition: {date}", { date: briefingDate(newer, locale) })}
                off={newer === null || pending}
                onClick={() => newer !== null && go(newer)}
              >
                <ChevronRight size={16} strokeWidth={1.5} aria-hidden />
              </StepButton>
            </nav>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <p className="type-label text-text-muted">
              {count === 1
                ? t("Published {time} UTC · 1 development", { time: published })
                : t("Published {time} UTC · {count} developments", { time: published, count })}
            </p>
            <Button
              size="sm"
              onClick={() => void copy(briefingText(briefing, locale, `${window.location.origin}/briefing?day=${briefing.day}`))}
              aria-label={t("Copy the {date} briefing as text", { date })}
              className={cn(copied === "copied" && "text-positive", copied === "failed" && "text-negative")}
            >
              {copied === "copied" ? <Check size={14} strokeWidth={1.75} aria-hidden /> : <Copy size={14} strokeWidth={1.5} aria-hidden />}
              {copied === "copied" ? t("Copied") : copied === "failed" ? t("Couldn't copy") : t("Copy")}
            </Button>
            {/* Said aloud as well as shown: a label change is not announced. */}
            <span aria-live="polite" className="sr-only">
              {copied === "copied" ? t("Copied the {date} briefing", { date }) : copied === "failed" ? t("Could not copy the briefing") : ""}
            </span>
          </div>
        </header>

        <ol aria-label={t("Developments")} className="mt-1 flex list-none flex-col">
          {briefing.items.map((item, index) => (
            <ItemRow key={`${briefing.day}-${index}`} item={item} index={index} />
          ))}
        </ol>
      </section>

      <AndMore extras={briefing.extras} />

      <p className="type-label px-1 text-text-muted">
        {t("Written by Elyra's AI from the sources linked on each item and checked against them; where a line did not hold, the source's own words are shown. Not investment advice.")}
      </p>
    </>
  );
}
