"use client";

import { useState } from "react";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, ChevronDown, ExternalLink } from "lucide-react";
import { InfoTip, Tip } from "@/components/shell/RouteDrawer";
import { COINGECKO_ATTRIBUTION_URL, SourceLine } from "@/components/exitWatch/parts";
import { EVENT_POOL_LIMIT, recordsLiquidityEvents } from "@/lib/exitWatch/evidence";
import { formatTokenAmount, shortMint, toNumber, tokenLabelFor } from "@/lib/exitWatch/present";
import type { ExitPools, ExitPosition, LiquidityEventRef, PoolEvents, PoolRef, SourceRef } from "@/lib/exitWatch/types";
import { formatCompactUsd, formatRelativeTime, formatTimestamp } from "@/lib/format";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   Pool evidence: where this token's liquidity sits, as CoinGecko reports it.

   Each top pool with its DEX, its address (linked to Solscan and to its
   GeckoTerminal page), its reported USD reserves and its last hour's and
   day's trading. For pools on a DEX CoinGecko records liquidity events for
   — on Solana, PumpSwap and Meteora DAMM v2 — the recorded adds and
   removes, each with its amounts, its time and its transaction. A removal
   shown here is a recorded event and is called what it is; this panel never
   reads a withdrawal into reserves alone. When no event data exists for a
   pool, the panel says why in words (no supported DEX, not on this plan,
   none recorded, unreadable) and the reserves and trades still stand.
--------------------------------------------------------------------------- */

/** Pools shown before "Show all". */
const FIRST_POOLS = 5;
/** Events shown per pool before "Show all". */
const FIRST_EVENTS = 5;

function compactUsd(text: string | null): string | null {
  const value = toNumber(text);
  return value === null ? null : formatCompactUsd(value);
}

export function PoolEvidence({
  pools,
  position,
  now,
  source = null,
}: {
  pools: ExitPools;
  position: Pick<ExitPosition, "symbol" | "mint" | "verified" | "decimals">;
  now: number | null;
  /** Where the pools were read. Without a CoinGecko key they come from GeckoTerminal's public API, and CoinGecko's attribution guide names GeckoTerminal for that. */
  source?: SourceRef | null;
}) {
  const t = useT();
  const [all, setAll] = useState(false);
  const events = pools.events ?? [];
  const recorded = pools.pools.filter(recordsLiquidityEvents);
  const shown = all ? pools.pools : pools.pools.slice(0, FIRST_POOLS);
  const geckoTerminal = source?.name === "GeckoTerminal";

  return (
    <section className="flex flex-col gap-3" aria-labelledby="pool-evidence-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h3 id="pool-evidence-title" className="type-body-sm flex items-center gap-1 font-medium text-text-primary">
          {t("Pool evidence")}
          <InfoTip text={t("The token's top pools as CoinGecko ranks them, with the reserves and trading CoinGecko reports for each. Reserves move with price as well as with deposits and withdrawals.")} />
        </h3>
        {pools.fetchedAt !== null && (
          <SourceLine name={geckoTerminal ? "GeckoTerminal" : "CoinGecko"} href={`https://www.geckoterminal.com/solana/tokens/${position.mint}/pools`} detail={t("top pools")} at={pools.fetchedAt} now={now} />
        )}
      </div>

      {pools.status === "error" && (
        <Note tone="caution">{t("CoinGecko's pools couldn't be read this time, so there is no pool evidence for this check. The quotes above stand on their own.")}</Note>
      )}
      {pools.status === "empty" && <Note>{t("CoinGecko lists no pools for this token on Solana.")}</Note>}

      {pools.status === "ok" && (
        <>
          <ol className="flex flex-col gap-2">
            {shown.map((pool, index) => (
              <li key={pool.address}>
                <PoolCard pool={pool} rank={index + 1} position={position} now={now} events={events.find((entry) => entry.pool === pool.address) ?? null} />
              </li>
            ))}
          </ol>
          {pools.pools.length > FIRST_POOLS && (
            <button
              type="button"
              onClick={() => setAll((open) => !open)}
              aria-expanded={all}
              className="type-label inline-flex items-center gap-1 self-start rounded-chip text-text-secondary hover:text-text-primary"
            >
              <ChevronDown size={13} strokeWidth={1.5} aria-hidden className={cn("transition-transform", all && "rotate-180")} />
              {all ? t("Show the top {count} only", { count: FIRST_POOLS }) : t("Show all {count} pools", { count: pools.pools.length })}
            </button>
          )}
          <p className="type-label text-text-muted">
            {recorded.length === 0
              ? t("CoinGecko records liquidity adds and removes only for PumpSwap and Meteora DAMM v2 pools on Solana. None of this token's top pools is on either, so the evidence here is each pool's reported reserves and trading.")
              : recorded.length > EVENT_POOL_LIMIT
                ? t("CoinGecko records liquidity adds and removes only for PumpSwap and Meteora DAMM v2 pools on Solana. Events are read for the {count} highest-ranked of them.", { count: EVENT_POOL_LIMIT })
                : t("CoinGecko records liquidity adds and removes only for PumpSwap and Meteora DAMM v2 pools on Solana, from May 2026.")}
          </p>
        </>
      )}

      <p className="type-label text-text-muted">
        <a
          href={geckoTerminal ? "https://www.geckoterminal.com" : "https://www.coingecko.com/en/api"}
          target="_blank"
          rel="noopener noreferrer"
          className="text-text-secondary underline underline-offset-2 hover:text-text-primary"
        >
          {geckoTerminal ? t("On-chain data provided by GeckoTerminal") : t("On-chain data by CoinGecko")}
        </a>
        {" · "}
        <a href={COINGECKO_ATTRIBUTION_URL} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-text-secondary hover:underline">
          {t("Attribution guide")}
        </a>
      </p>
    </section>
  );
}

function Note({ children, tone }: { children: React.ReactNode; tone?: "caution" }) {
  return (
    <div role="status" className={cn("flex items-start gap-2 rounded-card border bg-surface-raised p-3", tone === "caution" ? "border-caution/40" : "border-border-subtle")}>
      {tone === "caution" && <AlertTriangle size={14} strokeWidth={1.5} aria-hidden className="mt-0.5 shrink-0 text-caution" />}
      <p className="type-label text-text-secondary">{children}</p>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="type-label text-text-muted">{label}</dt>
      <dd className="type-data-sm min-w-0 text-text-primary">{children}</dd>
    </div>
  );
}

function Trades({ value }: { value: PoolRef["transactions24h"] }) {
  const t = useT();
  if (value === null) return <span className="text-text-muted">{t("Not reported")}</span>;
  return <span className="tabular-nums">{t("{buys} buys · {sells} sells", { buys: value.buys.toLocaleString("en-US"), sells: value.sells.toLocaleString("en-US") })}</span>;
}

function PoolCard({ pool, rank, position, now, events }: { pool: PoolRef; rank: number; position: Pick<ExitPosition, "symbol" | "mint" | "verified" | "decimals">; now: number | null; events: PoolEvents | null }) {
  const t = useT();
  const reserve = compactUsd(pool.reserveUsd);
  return (
    <article className="@container flex min-w-0 flex-col gap-2 rounded-card border border-border-subtle bg-surface-raised p-3">
      <header className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="type-label tabular-nums text-text-muted">#{rank}</span>
        <h4 className="type-body-sm min-w-0 truncate font-medium text-text-primary" title={pool.name}>
          {pool.name}
        </h4>
        <span className="type-label rounded-chip border border-border-subtle px-1.5 text-text-secondary">{pool.dex?.name ?? pool.dex?.id ?? t("Unknown DEX")}</span>
      </header>
      <p className="type-label flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-text-muted">
        <span className="type-mono-addr truncate text-text-secondary" title={pool.address}>
          {shortMint(pool.address)}
        </span>
        <a href={pool.accountUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline-offset-2 hover:text-text-secondary hover:underline">
          {t("Solscan")}
          <ExternalLink size={11} strokeWidth={1.5} aria-hidden />
        </a>
        <a href={pool.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline-offset-2 hover:text-text-secondary hover:underline">
          {t("GeckoTerminal")}
          <ExternalLink size={11} strokeWidth={1.5} aria-hidden />
        </a>
      </p>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 @[30rem]:grid-cols-4">
        <Fact label={t("Reported reserves")}>{reserve === null ? <span className="text-text-muted">{t("Not reported")}</span> : <span title={`$${pool.reserveUsd}`}>{reserve}</span>}</Fact>
        <Fact label={t("Volume, 24h")}>
          {compactUsd(pool.volume24hUsd) ?? <span className="text-text-muted">{t("Not reported")}</span>}
          {pool.volume1hUsd !== null && <span className="type-label block text-text-muted">{t("{value} in the last hour", { value: compactUsd(pool.volume1hUsd) ?? "—" })}</span>}
        </Fact>
        <Fact label={t("Trades, 24h")}>
          <Trades value={pool.transactions24h} />
        </Fact>
        <Fact label={t("Trades, last hour")}>
          <Trades value={pool.transactions1h} />
        </Fact>
      </dl>
      {pool.createdAt !== null && now !== null && (
        <p className="type-label text-text-muted">
          {t("Pool created")}{" "}
          <time dateTime={pool.createdAt} title={formatTimestamp(pool.createdAt, t.locale)}>
            {formatRelativeTime(pool.createdAt, now, t.locale)}
          </time>
        </p>
      )}
      {recordsLiquidityEvents(pool) && <PoolEventList pool={pool} events={events} position={position} now={now} />}
    </article>
  );
}

/** Why a recorded DEX's pool shows no events, in words. */
function eventsNote(events: PoolEvents | null, t: ReturnType<typeof useT>): string | null {
  if (events === null) return t("Events are read for the {count} highest-ranked PumpSwap and Meteora DAMM v2 pools only; this one was not read.", { count: EVENT_POOL_LIMIT });
  switch (events.status) {
    case "ok":
      return null;
    case "empty":
      return t("CoinGecko has recorded no liquidity adds or removes for this pool since May 2026.");
    case "plan":
      return t("Liquidity events need a CoinGecko Analyst plan or above, and this server's key does not include them. Reserves and trades above still apply.");
    case "refused":
      return t("CoinGecko refused the liquidity events request on this server's plan. Reserves and trades above still apply.");
    case "unsupported":
      return t("CoinGecko answered that it does not record liquidity events for this pool.");
    default:
      return t("Liquidity events couldn't be read this time. Reserves and trades above still apply.");
  }
}

function PoolEventList({ pool, events, position, now }: { pool: PoolRef; events: PoolEvents | null; position: Pick<ExitPosition, "symbol" | "mint" | "verified" | "decimals">; now: number | null }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const note = eventsNote(events, t);
  const list = events?.events ?? [];
  const shown = all ? list : list.slice(0, FIRST_EVENTS);
  return (
    <div className="flex flex-col gap-1.5 border-t border-border-subtle pt-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h5 className="type-label text-text-secondary">{t("Recorded liquidity events")}</h5>
        {events !== null && events.fetchedAt !== null && (
          <SourceLine name="CoinGecko" href={pool.url} detail={t("liquidity events")} at={events.fetchedAt} now={now} />
        )}
      </div>
      {note !== null ? (
        <p className="type-label text-text-muted">{note}</p>
      ) : (
        <>
          <ul className="flex flex-col gap-1.5">
            {shown.map((event) => (
              <li key={event.id}>
                <EventRow event={event} position={position} now={now} />
              </li>
            ))}
          </ul>
          {list.length > FIRST_EVENTS && (
            <button type="button" onClick={() => setAll((open) => !open)} aria-expanded={all} className="type-label self-start rounded-chip text-text-secondary hover:text-text-primary">
              {all ? t("Show fewer") : t("Show all {count} events", { count: list.length })}
            </button>
          )}
          {events?.more === true && (
            <p className="type-label text-text-muted">
              {t("The {count} most recent events.", { count: list.length })}{" "}
              <a href={pool.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-text-secondary">
                {t("Older ones on GeckoTerminal")}
              </a>
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** One recorded event: direction, amounts, value, time and transaction. A removal is a recorded withdrawal and says so. */
export function EventRow({ event, position, now }: { event: LiquidityEventRef; position: Pick<ExitPosition, "symbol" | "mint" | "verified" | "decimals">; now: number | null }) {
  const t = useT();
  const removed = event.kind === "remove";
  const base = tokenLabelFor(event.baseTokenAddress, position);
  const quote = tokenLabelFor(event.quoteTokenAddress, position);
  /* Amounts are whole tokens; the position's own decimals bound its side, nine (SOL's) the other. */
  const baseDecimals = event.baseTokenAddress === position.mint ? position.decimals : 9;
  const quoteDecimals = event.quoteTokenAddress === position.mint ? position.decimals : 9;
  const volume = compactUsd(event.volumeUsd);
  return (
    <div className="flex min-w-0 items-start gap-2">
      {removed ? (
        <ArrowUpRight size={14} strokeWidth={1.5} aria-hidden className="mt-0.5 shrink-0 text-caution" />
      ) : (
        <ArrowDownLeft size={14} strokeWidth={1.5} aria-hidden className="mt-0.5 shrink-0 text-text-secondary" />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="type-body-sm text-text-primary">
          <span className={cn("font-medium", removed && "text-caution")}>{removed ? t("Liquidity withdrawn") : t("Liquidity added")}</span>
          {volume !== null && <span className="text-text-secondary"> · {t("{value} at the time", { value: volume })}</span>}
        </span>
        <span className="type-data-sm min-w-0 text-text-secondary">
          <Tip openOnTap label={t("{base} {baseUnit} and {quote} {quoteUnit}, exactly as recorded", { base: event.baseTokenAmount, baseUnit: base, quote: event.quoteTokenAmount, quoteUnit: quote })}>
            <span tabIndex={0} className="tabular-nums">
              {t("{base} {baseUnit} + {quote} {quoteUnit}", { base: formatTokenAmount(event.baseTokenAmount, baseDecimals), baseUnit: base, quote: formatTokenAmount(event.quoteTokenAmount, quoteDecimals), quoteUnit: quote })}
            </span>
          </Tip>
        </span>
        <span className="type-label text-text-muted">
          {now !== null && (
            <time dateTime={event.at} title={formatTimestamp(event.at, t.locale)}>
              {formatRelativeTime(event.at, now, t.locale)}
            </time>
          )}
          {" · "}
          <a href={event.txUrl} target="_blank" rel="noopener noreferrer" className="type-mono-addr underline-offset-2 hover:text-text-secondary hover:underline">
            {t("Transaction {hash}", { hash: shortMint(event.txHash) })}
          </a>
        </span>
      </div>
    </div>
  );
}
