"use client";

import { useState } from "react";
import { Megaphone, RefreshCw, Users, Zap } from "lucide-react";
import { SkeletonRows } from "@/components/portfolio/primitives";
import { DrawerCard } from "@/components/shell/RouteDrawer";
import { Button } from "@/components/ui/Button";
import { Notice, Segmented } from "@/components/scout/parts";
import { formatCompactUsd, formatRelativeTime } from "@/lib/format";
import { useT } from "@/lib/i18n/client";
import type { FlowWindow, SmartMoneyResponse } from "@/lib/scout/types";
import { useScoutFeed } from "@/lib/scout/useScout";
import { useMinute } from "@/lib/useClock";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   Smart money: what Hyperliquid's most profitable traders just opened, what
   they hold, and the exchanges' own listing announcements — the signals an
   auto-buy can follow. Everything is public data, counted by code.
--------------------------------------------------------------------------- */

/** A count and what it counts, as one unit — "3 wallets" — so no figure stands unlabelled. */
function Count({ value, one, many, tone }: { value: number; one: string; many: string; tone?: string }) {
  return <span className={cn("type-data-sm whitespace-nowrap tabular-nums", tone ?? "text-text-secondary")}>{value === 1 ? one : many}</span>;
}

export function SmartMoneyTab() {
  const t = useT();
  const now = useMinute();
  const [window, setWindow] = useState<FlowWindow>("6h");
  const feed = useScoutFeed<SmartMoneyResponse>(`/api/scout/smart-money?window=${window}`, { pollMs: 120_000 });
  const board = feed.data;
  const hours = window === "1h" ? 1 : window === "6h" ? 6 : 24;
  /* When Hyperliquid could not be read, empty lists mean nothing: they say so instead of "no signal". */
  const unread = board !== null && board.error !== null;
  const side = (value: "long" | "short") => (value === "long" ? "text-positive" : "text-negative");

  return (
    <>
      <div className="flex flex-col gap-1.5 px-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented
            label={t("Window")}
            value={window}
            onChange={setWindow}
            options={[
              ["1h", t("1 hour")],
              ["6h", t("6 hours")],
              ["24h", t("24 hours")],
            ]}
          />
          <Button size="sm" variant="ghost" onClick={() => void feed.refresh()} disabled={feed.loading && board !== null}>
            <RefreshCw size={13} aria-hidden className={cn(feed.loading && board !== null && "animate-spin")} /> {t("Refresh")}
          </Button>
        </div>
        {board !== null && board.cohort.wallets > 0 && (
          <p className="type-label text-text-muted" aria-live="polite">
            {t("{read} of {wallets} wallets read", { read: board.cohort.read, wallets: board.cohort.wallets })}
            {board.cohort.at !== null && now !== null && ` · ${t("updated {when}", { when: formatRelativeTime(board.cohort.at, now, t.locale) })}`}
          </p>
        )}
      </div>

      {feed.error !== null && <Notice tone="negative">{feed.error}</Notice>}
      {board?.error && <Notice tone="caution">{board.error}</Notice>}

      <DrawerCard icon={Zap} title={t("Signals")}>
        <div className="flex flex-col gap-2">
          <p className="type-label text-text-secondary">
            {t("A market where at least three of the cohort opened the same side in the window, and few opened the other. Counted by wallet: one whale is one opinion.")}
          </p>
          {feed.loading && board === null ? (
            <SkeletonRows rows={3} />
          ) : unread ? (
            <p className="type-body-sm text-text-secondary">{t("Could not be read just now.")}</p>
          ) : (board?.signals ?? []).length === 0 ? (
            <p className="type-body-sm text-text-secondary">{t("No signal in the last {hours} h. Smart money is not crowding into one side of anything.", { hours })}</p>
          ) : (
            <>
              <ul className="flex flex-col divide-y divide-border-subtle">
                {board?.signals.map((signal) => (
                  <li key={`${signal.coin}-${signal.side}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2 first:pt-0 last:pb-0">
                    <span className="flex min-w-0 items-baseline gap-2.5">
                      <span className="type-body-sm min-w-10 font-semibold text-text-primary">{signal.coin}</span>
                      <span className={cn("type-label whitespace-nowrap", side(signal.side))}>{signal.side === "long" ? t("Opening longs") : t("Opening shorts")}</span>
                    </span>
                    <span className="flex items-baseline gap-3">
                      <Count value={signal.wallets} one={t("1 wallet")} many={t("{count} wallets", { count: signal.wallets })} tone="text-text-primary" />
                      <Count value={signal.against} one={t("1 against")} many={t("{count} against", { count: signal.against })} />
                      <span className="type-data-sm whitespace-nowrap tabular-nums text-text-primary">
                        <span className="sr-only">{signal.side === "long" ? t("Bought in the window:") : t("Sold in the window:")} </span>
                        {formatCompactUsd(signal.usd)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="type-label border-t border-border-subtle pt-2 text-text-muted">
                {t("Wallets opened that side; against opened the other. The dollar figure is all the cohort bought (longs) or sold (shorts) in that market in the window, opening and closing fills alike.")}
              </p>
            </>
          )}
        </div>
      </DrawerCard>

      <DrawerCard icon={Users} title={t("Cohort activity")}>
        <div className="flex flex-col gap-2">
          <p className="type-label text-text-secondary">
            {t("Everything the cohort opened and closed in the window, signal or not. One wallet counts once, however many positions it opened or closed.")}
          </p>
          {feed.loading && board === null ? (
            <SkeletonRows rows={5} />
          ) : unread ? (
            <p className="type-body-sm text-text-secondary">{t("Could not be read just now.")}</p>
          ) : (board?.flows ?? []).length === 0 ? (
            <p className="type-body-sm text-text-secondary">{t("The cohort has not traded in this window.")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border-subtle">
              {board?.flows.slice(0, 15).map((flow) => (
                <li key={flow.coin} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 flex-col gap-0.5 border-r border-border-subtle pr-3">
                    <span className="type-body-sm font-semibold text-text-primary">{flow.coin}</span>
                    <span className="type-label text-text-muted">
                      {t("Bought")} <span className="type-data-sm tabular-nums text-positive">{formatCompactUsd(flow.boughtUsd)}</span>
                    </span>
                    <span className="type-label text-text-muted">
                      {t("Sold")} <span className="type-data-sm tabular-nums text-negative">{formatCompactUsd(flow.soldUsd)}</span>
                    </span>
                  </div>
                  <dl className="grid grid-cols-[auto_auto] content-center items-baseline gap-x-2 gap-y-1">
                    <dt className="type-label text-text-muted">{t("Opened:")}</dt>
                    <dd className="type-data-sm tabular-nums text-text-secondary">
                      {t("{long} long, {short} short", { long: flow.openedLong, short: flow.openedShort })}
                    </dd>
                    <dt className="type-label text-text-muted">{t("Closed:")}</dt>
                    <dd className="type-data-sm tabular-nums text-text-secondary">
                      {t("{long} long, {short} short", { long: flow.closedLong, short: flow.closedShort })}
                    </dd>
                  </dl>
                </li>
              ))}
            </ul>
          )}
          {(board?.flows ?? []).length > 0 && (
            <p className="type-label border-t border-border-subtle pt-2 text-text-muted">
              {t("Bought and sold are the cohort's fills in that market in the window, in dollars. Opened and closed count wallets, not positions.")}
            </p>
          )}
          {(board?.holdings ?? []).length > 0 && (
            <div className="flex flex-col gap-1 border-t border-border-subtle pt-2">
              <h3 className="type-eyebrow text-text-muted">{t("What they hold now")}</h3>
              <ul className="flex flex-wrap gap-1.5">
                {board?.holdings.map((holding) => (
                  <li key={`${holding.coin}-${holding.side}`} className="type-label rounded-chip border border-border-subtle px-2 py-0.5 text-text-secondary">
                    <span className="text-text-primary">{holding.coin}</span>{" "}
                    <span className={holding.side === "LONG" ? "text-positive" : "text-negative"}>{holding.side === "LONG" ? t("long") : t("short")}</span> ·{" "}
                    {typeof holding.of === "number" ? t("{wallets} of {total} wallets", { wallets: holding.wallets, total: holding.of }) : t("{wallets} wallets", { wallets: holding.wallets })}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </DrawerCard>

      <DrawerCard icon={Megaphone} title={t("Official listing announcements")}>
        <div className="flex flex-col gap-2">
          <p className="type-label text-text-secondary">
            {t("From the exchanges' own feeds, not posts about them. A listing claim in a read is checked against these.")}
          </p>
          {(board?.feeds ?? []).length > 0 && (
            <p className="type-label text-text-muted">
              {board?.feeds.map((entry) => `${entry.exchange} ${entry.ok ? "✓" : "✕"}`).join(" · ")}
            </p>
          )}
          {feed.loading && board === null ? (
            <SkeletonRows rows={3} />
          ) : (board?.announcements ?? []).length === 0 ? (
            <p className="type-body-sm text-text-secondary">{t("No crypto listing announced in the last week.")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border-subtle">
              {board?.announcements.map((entry) => (
                <li key={`${entry.exchange}-${entry.url}`} className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={cn("type-eyebrow", entry.kind === "listing" ? "text-positive" : "text-negative")}>
                      {entry.exchange} · {entry.kind === "listing" ? t("Listing") : t("Delisting")}
                    </span>
                    {now !== null && <span className="type-label shrink-0 text-text-muted">{formatRelativeTime(entry.at, now, t.locale)}</span>}
                  </div>
                  <a href={entry.url} target="_blank" rel="noreferrer noopener" className="type-label text-text-primary hover:underline pointer-coarse:-my-2 pointer-coarse:py-2">
                    {entry.title}
                  </a>
                  {entry.coins.length > 0 && <span className="type-label text-accent">{t("Trades on Hyperliquid: {coins}", { coins: entry.coins.join(", ") })}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </DrawerCard>

      {board !== null && (
        <p className="type-label px-1 text-text-muted">
          {t("What the most profitable Hyperliquid traders over 30 days opened, closed and hold, from Hyperliquid's public data. Counted by wallet, not by dollar. Observational, not financial advice.")}
        </p>
      )}
    </>
  );
}
