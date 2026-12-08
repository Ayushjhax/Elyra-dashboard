"use client";

import { useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, Equal, ExternalLink, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { InfoTip } from "@/components/shell/RouteDrawer";
import { Button } from "@/components/ui/Button";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { EventRow } from "@/components/exitWatch/PoolEvidence";
import { COINGECKO_ATTRIBUTION_URL, FailureCard, JUPITER_URL, PriceSourceLine, SourceLine } from "@/components/exitWatch/parts";
import { compareChecks, type CheckComparison, type MatchedSize, type PoolComparison } from "@/lib/exitWatch/history";
import { formatBps, formatSignedBps, formatSignedUnits, formatTokenAmount, formatTolerance, headlineStep, oldestQuote, positionLabel, sharesLabel, shortMint, toNumber } from "@/lib/exitWatch/present";
import type { ExitPosition, SavedCheck } from "@/lib/exitWatch/types";
import type { HistoryState } from "@/lib/exitWatch/useExitWatch";
import { formatCompactUsd, formatRelativeTime, formatTimestamp } from "@/lib/format";
import { useT } from "@/lib/i18n/client";
import { msg } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   Exit Watch history: one position's saved checks, and any two of them side
   by side.

   Every saved check is the server's own sealed result, so both sides of a
   comparison are figures as computed, each with its sources and times. The
   comparison itself is lib/exitWatch/history.ts: only identical input
   amounts are compared (a size tested in one check only is listed, never
   compared), proceeds and shortfall change exactly, and a pool's reserves
   are compared only with the same pool. A fall in reported reserves is an
   observation unless the later check recorded a removal from that pool
   between the two checks.
--------------------------------------------------------------------------- */

const MASK = "▒▒▒▒▒▒";

type Unit = Pick<ExitPosition, "symbol" | "mint" | "verified" | "decimals">;

function usdc(text: string | null, decimals: number, masked: boolean): string {
  if (text === null) return "—";
  if (masked) return MASK;
  return (toNumber(text) ?? 0).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function signedPct(text: string | null): string | null {
  if (text === null) return null;
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  const body = Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(value) < 0.01 && value !== 0 ? 4 : 2 });
  return value === 0 ? "0.00%" : `${value > 0 ? "+" : "-"}${body}%`;
}

function checkLabel(saved: SavedCheck, t: ReturnType<typeof useT>, masked: boolean): string {
  const position = saved.check.position;
  const amount = masked && position.kind === "holding" ? MASK : formatTokenAmount(position.amountDecimal, position.decimals);
  const time = formatTimestamp(saved.check.checkedAt, t.locale);
  return position.kind === "sample" ? t("{time} · sample of {amount}", { time, amount }) : t("{time} · wallet, {amount}", { time, amount });
}

export function History({
  state,
  unit,
  now,
  hidden,
  signedIn,
  onSignIn,
  onRetry,
  onDelete,
}: {
  state: HistoryState;
  unit: Unit;
  now: number | null;
  /** The balances toggle: hides a holding's amounts, never a ratio. */
  hidden: boolean;
  signedIn: boolean;
  onSignIn: () => void;
  onRetry: () => void;
  onDelete: (id: string) => Promise<boolean>;
}) {
  const t = useT();
  const label = positionLabel(unit);
  const [picked, setPicked] = useState<{ a: string | null; b: string | null }>({ a: null, b: null });

  if (!signedIn) {
    return (
      <div className="flex flex-col gap-2 rounded-card border border-dashed border-border-subtle p-4">
        <p className="type-body-sm text-text-secondary">{t("Save checks to your account and compare them over time: the same input amount, before and after, with the source and time on each side.")}</p>
        <Button variant="accent" size="sm" onClick={onSignIn} className="self-start">
          {t("Sign in to see your history")}
        </Button>
        <p className="type-label text-text-muted">{t("Samples run without signing in, and nothing is saved unless you save it.")}</p>
      </div>
    );
  }
  if (state.status === "idle" || (state.status === "loading" && state.checks.length === 0)) {
    return (
      <div className="flex flex-col gap-2" role="status">
        <span className="sr-only">{t("Loading saved checks…")}</span>
        {[0, 1].map((index) => (
          <div key={index} className="h-16 animate-pulse rounded-card border border-border-subtle bg-surface-raised" />
        ))}
      </div>
    );
  }
  if (state.status === "unconfigured") {
    return <Notice>{t("Saved checks aren't set up on this server yet, so there is no history to show.")}</Notice>;
  }
  if (state.status === "failed" && state.failure !== null) {
    return <FailureCard failure={state.failure} onRetry={onRetry} />;
  }

  const checks = state.checks;
  /* Newest first: by default the latest check against the one before it. */
  const a = checks.find((saved) => saved.id === picked.a) ?? checks[1] ?? null;
  const b = checks.find((saved) => saved.id === picked.b) ?? checks[0] ?? null;
  const masked = hidden && checks.some((saved) => saved.check.position.kind === "holding");
  const result = a !== null && b !== null ? compareChecks(a, b) : null;

  return (
    <div className={cn("flex flex-col gap-4", state.status === "loading" && "opacity-60")} aria-busy={state.status === "loading"}>
      {state.unverified > 0 && (
        <Notice tone="caution">
          {state.unverified === 1
            ? t("One saved check no longer matches the result its seal covered, so it is not shown.")
            : t("{count} saved checks no longer match the results their seals covered, so they are not shown.", { count: state.unverified })}
        </Notice>
      )}

      {checks.length === 0 && <Notice>{t("No saved checks for {unit} yet. Run a check, then save it. Two saved checks of this position can be compared.", { unit: label })}</Notice>}
      {checks.length === 1 && <Notice>{t("One saved check. Save another check of {unit} later to compare the two.", { unit: label })}</Notice>}

      {checks.length >= 2 && a !== null && b !== null && (
        <section className="flex flex-col gap-3" aria-labelledby="history-compare-title">
          <h3 id="history-compare-title" className="type-body-sm font-medium text-text-primary">
            {t("Before and after")}
          </h3>
          <div className="grid grid-cols-1 gap-2 @[30rem]:grid-cols-2">
            <Picker id="history-a" label={t("Compare")} value={a.id} checks={checks} masked={masked} onChange={(id) => setPicked((current) => ({ ...current, a: id }))} />
            <Picker id="history-b" label={t("With")} value={b.id} checks={checks} masked={masked} onChange={(id) => setPicked((current) => ({ ...current, b: id }))} />
          </div>
          {result !== null && !result.ok && <Notice>{t("Pick two different checks to compare.")}</Notice>}
          {result !== null && result.ok && <Comparison comparison={result.comparison} checks={checks} unit={unit} now={now} masked={masked} />}
        </section>
      )}

      {checks.length > 0 && <SavedList checks={checks} unit={unit} now={now} masked={masked} onDelete={onDelete} />}
    </div>
  );
}

function Notice({ children, tone }: { children: React.ReactNode; tone?: "caution" }) {
  return (
    <div role="status" className={cn("flex items-start gap-2 rounded-card border bg-surface-raised p-3", tone === "caution" ? "border-caution/40" : "border-border-subtle")}>
      {tone === "caution" && <AlertTriangle size={14} strokeWidth={1.5} aria-hidden className="mt-0.5 shrink-0 text-caution" />}
      <p className="type-label text-text-secondary">{children}</p>
    </div>
  );
}

function Picker({ id, label, value, checks, masked, onChange }: { id: string; label: string; value: string; checks: SavedCheck[]; masked: boolean; onChange: (id: string) => void }) {
  const t = useT();
  return (
    <label htmlFor={id} className="flex min-w-0 flex-col gap-1">
      <span className="type-label text-text-muted">{label}</span>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="type-body-sm h-[var(--control-h)] min-w-0 rounded-control border border-border-strong bg-surface-base px-2 text-text-primary outline-none focus-visible:border-accent"
      >
        {checks.map((saved) => (
          <option key={saved.id} value={saved.id}>
            {checkLabel(saved, t, masked)}
          </option>
        ))}
      </select>
    </label>
  );
}

function Comparison({ comparison, checks, unit, now, masked }: { comparison: CheckComparison; checks: SavedCheck[]; unit: Unit; now: number | null; masked: boolean }) {
  const t = useT();
  const before = checks.find((saved) => saved.id === comparison.before.id);
  const after = checks.find((saved) => saved.id === comparison.after.id);
  const label = positionLabel(unit);
  if (before === undefined || after === undefined) return null;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-2 @[30rem]:grid-cols-2">
        <Side title={t("Before")} saved={before} unit={unit} now={now} masked={masked} />
        <Side title={t("After")} saved={after} unit={unit} now={now} masked={masked} />
      </div>

      <section className="flex flex-col gap-2" aria-labelledby="history-sizes-title">
        <h4 id="history-sizes-title" className="type-label flex items-center gap-1 text-text-muted">
          {t("Quoted proceeds at the same input")}
          <InfoTip text={t("Only sizes tested with exactly the same number of tokens in both checks are compared. Proceeds are the USDC Jupiter expected to deliver; the shortfall is against CoinGecko's price at each check's own time.")} />
        </h4>
        {comparison.positionChanged && (
          <Notice>{t("The position was a different size in these checks, so each percentage stands for a different number of tokens. Only identical amounts are compared.")}</Notice>
        )}
        {comparison.matched.length > 0 ? (
          <MatchedTable rows={comparison.matched} unit={label} decimals={unit.decimals} outputDecimals={comparison.output.decimals} masked={masked} />
        ) : (
          <Notice>{t("No input amount was tested in both checks, so there is nothing to compare like for like.")}</Notice>
        )}
        {comparison.unmatched.length > 0 && (
          <div className="flex flex-col gap-1">
            <h5 className="type-label text-text-muted">{t("Tested in one check only, not compared")}</h5>
            <ul className="flex flex-col gap-0.5">
              {comparison.unmatched.map((row) => {
                const values = { amount: masked ? MASK : formatTokenAmount(row.amountDecimal, unit.decimals), unit: label, share: sharesLabel(row.percents) };
                return (
                  <li key={`${row.side}-${row.amount}`} className="type-data-sm text-text-secondary">
                    {row.side === "before" ? t("{amount} {unit} ({share}), before only", values) : t("{amount} {unit} ({share}), after only", values)}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      <PoolReadings comparison={comparison} unit={unit} now={now} />
    </div>
  );
}

function Side({ title, saved, unit, now, masked }: { title: string; saved: SavedCheck; unit: Unit; now: number | null; masked: boolean }) {
  const t = useT();
  const { check } = saved;
  const quotedAt = oldestQuote(check);
  const step = headlineStep(check.steps);
  const hide = masked && check.position.kind === "holding";
  return (
    <article className="flex min-w-0 flex-col gap-1.5 rounded-card border border-border-subtle bg-surface-raised p-3">
      <header className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h5 className="type-label font-medium text-text-primary">{title}</h5>
        <span className="type-label text-text-muted">{check.position.kind === "sample" ? t("Sample size") : t("Your wallet")}</span>
      </header>
      <p className="type-data-sm text-text-primary">
        <time dateTime={check.checkedAt}>{formatTimestamp(check.checkedAt, t.locale)}</time>
        {now !== null && <span className="text-text-muted"> · {formatRelativeTime(check.checkedAt, now, t.locale)}</span>}
      </p>
      <p className="type-label text-text-secondary">
        {t("{amount} {unit} position · tolerance {value} bps", { amount: hide ? MASK : formatTokenAmount(check.position.amountDecimal, check.position.decimals), unit: positionLabel(unit), value: formatTolerance(check.tolerance.bps) })}
      </p>
      {step !== null && step.shortfallBps !== null && (
        <p className="type-label text-text-secondary">{t("{share}: {value} bps shortfall", { share: sharesLabel(step.percents), value: formatSignedBps(step.shortfallBps).replace(/^\+/, "") })}</p>
      )}
      <ul className="flex flex-col gap-0.5 border-t border-border-subtle pt-1.5">
        <li>
          <SourceLine name="Jupiter" href={JUPITER_URL} detail={t("quotes")} at={quotedAt} now={now} />
        </li>
        <li>
          {check.reference.token !== null ? (
            <PriceSourceLine read={check.reference.token} now={now} />
          ) : (
            <SourceLine name="CoinGecko" href="https://www.coingecko.com/en/api" detail={t("no price")} at={check.reference.fetchedAt} now={now} />
          )}
        </li>
        <li>
          <SourceLine name="CoinGecko" href="https://www.geckoterminal.com" detail={t("pool reserves")} at={check.pools.fetchedAt} now={now} />
        </li>
      </ul>
      <p className="type-label flex items-center gap-1 text-text-muted" title={saved.digest}>
        <ShieldCheck size={12} strokeWidth={1.5} aria-hidden />
        {t("Sealed by Elyra · SHA-256 {digest}", { digest: saved.digest.slice(0, 12) })}
      </p>
    </article>
  );
}

function Direction({ row }: { row: MatchedSize }) {
  const t = useT();
  if (row.direction === null) return <span className="text-text-muted">{t("Not comparable")}</span>;
  if (row.direction === "unchanged") {
    return (
      <span className="inline-flex items-center gap-1 text-text-secondary">
        <Equal size={12} strokeWidth={2} aria-hidden />
        {t("Unchanged")}
      </span>
    );
  }
  const better = row.direction === "better";
  return (
    <span className={cn("inline-flex items-center gap-1", better ? "text-positive" : "text-negative")}>
      {better ? <ArrowUp size={12} strokeWidth={2} aria-hidden /> : <ArrowDown size={12} strokeWidth={2} aria-hidden />}
      {better ? t("More proceeds") : t("Less proceeds")}
    </span>
  );
}

function sideStatus(side: MatchedSize["before"], t: ReturnType<typeof useT>): string {
  switch (side.status) {
    case "no_route":
      return t("No route");
    case "below_minimum":
      return t("Below minimum");
    case "zero_size":
      return t("Too small");
    case "rate_limited":
      return t("Rate-limited");
    default:
      return t("Failed");
  }
}

function MatchedTable({ rows, unit, decimals, outputDecimals, masked }: { rows: MatchedSize[]; unit: string; decimals: number; outputDecimals: number; masked: boolean }) {
  const t = useT();
  const proceeds = (side: MatchedSize["before"]) =>
    side.outAmountDecimal === null ? (
      <span className="text-text-muted">{sideStatus(side, t)}</span>
    ) : (
      <span className="tabular-nums" title={t("{value} USDC, exactly as quoted", { value: side.outAmountDecimal })}>
        {usdc(side.outAmountDecimal, outputDecimals, masked)}
      </span>
    );
  const change = (row: MatchedSize) =>
    row.proceedsChange === null ? (
      <span className="text-text-muted">—</span>
    ) : (
      <span className="flex flex-col items-end">
        <span className={cn("tabular-nums", row.direction === "better" && "text-positive", row.direction === "worse" && "text-negative")} title={t("{value} USDC, exactly", { value: row.proceedsChange.amountDecimal })}>
          {masked ? MASK : formatSignedUnits(row.proceedsChange.amountDecimal, outputDecimals)}
        </span>
        {row.proceedsChange.pct !== null && <span className="type-label tabular-nums text-text-muted">{signedPct(row.proceedsChange.pct)}</span>}
      </span>
    );
  const shortfall = (row: MatchedSize) => (
    <span className="flex flex-col items-end">
      <span className="tabular-nums">
        {row.before.shortfallBps === null ? "—" : formatBps(row.before.shortfallBps)}
        {" → "}
        {row.after.shortfallBps === null ? "—" : formatBps(row.after.shortfallBps)}
      </span>
      {row.shortfallChangeBps !== null && <span className="type-label tabular-nums text-text-muted">{t("{value} bps", { value: formatSignedBps(row.shortfallChangeBps) })}</span>}
    </span>
  );
  const input = (row: MatchedSize) => (
    <span className="flex flex-col">
      <span className="tabular-nums" title={`${row.amountDecimal} ${unit}`}>
        {masked ? MASK : `${formatTokenAmount(row.amountDecimal, decimals)} ${unit}`}
      </span>
      <span className="type-label text-text-muted">
        {sharesLabel(row.before.percents) === sharesLabel(row.after.percents)
          ? sharesLabel(row.before.percents)
          : t("{before} then {after}", { before: sharesLabel(row.before.percents), after: sharesLabel(row.after.percents) })}
      </span>
    </span>
  );
  const columns: Column<MatchedSize>[] = [
    { key: "input", header: msg("Input"), width: "120px", render: input },
    { key: "before", header: msg("Before (USDC)"), align: "right", width: "120px", render: (row) => proceeds(row.before) },
    { key: "after", header: msg("After (USDC)"), align: "right", width: "120px", render: (row) => proceeds(row.after) },
    { key: "change", header: msg("Change"), align: "right", width: "112px", render: change },
    { key: "shortfall", header: msg("Shortfall, bps"), align: "right", width: "120px", render: shortfall },
    { key: "direction", header: msg("Reading"), align: "right", width: "120px", render: (row) => <Direction row={row} /> },
  ];
  return (
    <div className="-mx-3 [--table-inset:12px]">
      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.amount}
        caption={msg("The same input amount, before and after")}
        minWidth={712}
        card={(row) => (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-start justify-between gap-2">
              {input(row)}
              <Direction row={row} />
            </div>
            <dl className="type-data-sm grid grid-cols-2 gap-x-3 gap-y-1">
              <dt className="type-label text-text-muted">{t("Before (USDC)")}</dt>
              <dd className="text-right">{proceeds(row.before)}</dd>
              <dt className="type-label text-text-muted">{t("After (USDC)")}</dt>
              <dd className="text-right">{proceeds(row.after)}</dd>
              <dt className="type-label text-text-muted">{t("Change")}</dt>
              <dd className="text-right">{change(row)}</dd>
              <dt className="type-label text-text-muted">{t("Shortfall, bps")}</dt>
              <dd className="text-right">{shortfall(row)}</dd>
            </dl>
          </div>
        )}
      />
    </div>
  );
}

function reserveText(pool: PoolComparison, t: ReturnType<typeof useT>): { text: string; tone: "caution" | "neutral" } {
  const values = { usd: pool.changeUsd === null ? "—" : formatCompactUsd(Math.abs(Number(pool.changeUsd))), pct: signedPct(pool.changePct) ?? "—" };
  switch (pool.reading) {
    case "declined":
      if (pool.removals.length > 0) {
        return {
          tone: "caution",
          text:
            pool.removals.length === 1
              ? t("Reported reserves fell {usd} ({pct}). CoinGecko recorded one liquidity withdrawal from this pool between these checks.", values)
              : t("Reported reserves fell {usd} ({pct}). CoinGecko recorded {count} liquidity withdrawals from this pool between these checks.", { ...values, count: pool.removals.length }),
        };
      }
      if (pool.coverage === "complete") {
        return { tone: "neutral", text: t("Reported reserves fell {usd} ({pct}). An observation, not a withdrawal: CoinGecko recorded none for this pool between these checks, and a lower price lowers reserves too.", values) };
      }
      if (pool.coverage === "partial") {
        return { tone: "neutral", text: t("Reported reserves fell {usd} ({pct}). An observation: the events saved with the later check don't reach back to the earlier one, so an earlier withdrawal would not show here.", values) };
      }
      return { tone: "neutral", text: t("Reported reserves fell {usd} ({pct}). An observation: no liquidity events were read for this pool, so a withdrawal can be neither confirmed nor ruled out.", values) };
    case "rose":
      return { tone: "neutral", text: t("Reported reserves rose {usd} ({pct}).", values) };
    case "unchanged":
      return { tone: "neutral", text: t("Reported reserves are unchanged.") };
    default:
      return { tone: "neutral", text: t("CoinGecko did not report reserves for this pool in one of the checks.") };
  }
}

function PoolReadings({ comparison, unit, now }: { comparison: CheckComparison; unit: Unit; now: number | null }) {
  const t = useT();
  const skipped = comparison.poolsOnlyBefore.length + comparison.poolsOnlyAfter.length;
  return (
    <section className="flex flex-col gap-2" aria-labelledby="history-pools-title">
      <h4 id="history-pools-title" className="type-label flex items-center gap-1 text-text-muted">
        {t("Reported reserves, same pool")}
        <InfoTip text={t("USD reserves as CoinGecko reported them at each check's time, for pools in both checks' top pools. Reserves move with price as well as with deposits and withdrawals; only a recorded removal is called a withdrawal.")} />
      </h4>
      {comparison.pools.length === 0 ? (
        <Notice>{t("No pool is in both checks' top pools, so no reserves can be compared.")}</Notice>
      ) : (
        <ul className="flex flex-col gap-2">
          {comparison.pools.map((pool) => {
            const reading = reserveText(pool, t);
            const before = pool.beforeReserveUsd === null ? "—" : formatCompactUsd(Number(pool.beforeReserveUsd));
            const after = pool.afterReserveUsd === null ? "—" : formatCompactUsd(Number(pool.afterReserveUsd));
            return (
              <li key={pool.address} className="flex min-w-0 flex-col gap-1.5 rounded-card border border-border-subtle bg-surface-raised p-3">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="type-body-sm min-w-0 truncate font-medium text-text-primary">{pool.name}</span>
                  {pool.dex !== null && <span className="type-label text-text-muted">{pool.dex.name ?? pool.dex.id}</span>}
                  <a
                    href={pool.accountUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={pool.address}
                    className="type-mono-addr type-label inline-flex items-center gap-0.5 text-text-muted underline-offset-2 hover:text-text-secondary hover:underline"
                  >
                    {shortMint(pool.address)}
                    <ExternalLink size={11} strokeWidth={1.5} aria-hidden />
                  </a>
                </div>
                <p className="type-data-sm tabular-nums text-text-primary">
                  <span title={pool.beforeReserveUsd === null ? undefined : `$${pool.beforeReserveUsd}`}>{before}</span>
                  {" → "}
                  <span title={pool.afterReserveUsd === null ? undefined : `$${pool.afterReserveUsd}`}>{after}</span>
                </p>
                <p className={cn("type-label flex items-start gap-1.5", reading.tone === "caution" ? "text-caution" : "text-text-secondary")}>
                  {reading.tone === "caution" && <AlertTriangle size={12} strokeWidth={1.5} aria-hidden className="mt-0.5 shrink-0" />}
                  {reading.text}
                </p>
                {pool.events.length > 0 && (
                  <ul className="flex flex-col gap-1.5 border-t border-border-subtle pt-1.5">
                    {pool.events.map((event) => (
                      <li key={event.id}>
                        <EventRow event={event} position={unit} now={now} />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {skipped > 0 && (
        <p className="type-label text-text-muted">
          {skipped === 1 ? t("One pool was in only one check's top pools, so it is not compared.") : t("{count} pools were in only one check's top pools, so they are not compared.", { count: skipped })}
        </p>
      )}
      <p className="type-label text-text-muted">
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer" className="text-text-secondary underline underline-offset-2 hover:text-text-primary">
          {t("On-chain data by CoinGecko")}
        </a>
        {" · "}
        <a href={COINGECKO_ATTRIBUTION_URL} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-text-secondary hover:underline">
          {t("Attribution guide")}
        </a>
      </p>
    </section>
  );
}

function SavedList({ checks, unit, now, masked, onDelete }: { checks: SavedCheck[]; unit: Unit; now: number | null; masked: boolean; onDelete: (id: string) => Promise<boolean> }) {
  const t = useT();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  return (
    <section className="flex flex-col gap-2" aria-labelledby="history-saved-title">
      <h3 id="history-saved-title" className="type-label text-text-muted">
        {checks.length === 1 ? t("One saved check") : t("{count} saved checks, newest first", { count: checks.length })}
      </h3>
      <ul className="flex flex-col divide-y divide-border-subtle rounded-card border border-border-subtle bg-surface-raised">
        {checks.map((saved) => {
          const step = headlineStep(saved.check.steps);
          const hide = masked && saved.check.position.kind === "holding";
          const time = formatTimestamp(saved.check.checkedAt, t.locale);
          return (
            <li key={saved.id} className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 p-3">
              <div className="flex min-w-0 flex-col">
                <span className="type-data-sm text-text-primary">
                  <time dateTime={saved.check.checkedAt}>{time}</time>
                  {now !== null && <span className="text-text-muted"> · {formatRelativeTime(saved.check.checkedAt, now, t.locale)}</span>}
                </span>
                <span className="type-label text-text-secondary">
                  {saved.check.position.kind === "sample" ? t("Sample size") : t("Your wallet")}
                  {" · "}
                  {t("{amount} {unit}", { amount: hide ? MASK : formatTokenAmount(saved.check.position.amountDecimal, saved.check.position.decimals), unit: positionLabel(unit) })}
                  {step !== null && step.shortfallBps !== null && <> · {t("{share}: {value} bps shortfall", { share: sharesLabel(step.percents), value: formatSignedBps(step.shortfallBps).replace(/^\+/, "") })}</>}
                </span>
              </div>
              {confirming === saved.id ? (
                <span className="flex items-center gap-1.5">
                  <Button
                    size="xs"
                    variant="danger"
                    disabled={deleting !== null}
                    onClick={async () => {
                      setDeleting(saved.id);
                      await onDelete(saved.id);
                      setDeleting(null);
                      setConfirming(null);
                    }}
                  >
                    {deleting === saved.id && <RefreshCw size={12} strokeWidth={1.5} aria-hidden className="animate-spin" />}
                    {t("Delete")}
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => setConfirming(null)} disabled={deleting !== null}>
                    {t("Keep")}
                  </Button>
                </span>
              ) : (
                <Button size="xs" variant="ghost" onClick={() => setConfirming(saved.id)} aria-label={t("Delete the check from {time}", { time })}>
                  <Trash2 size={12} strokeWidth={1.5} aria-hidden />
                  {t("Delete")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
