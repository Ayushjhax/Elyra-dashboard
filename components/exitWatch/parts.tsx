"use client";

import { ChevronRight, RefreshCw } from "lucide-react";
import { InfoTip, Tip } from "@/components/shell/RouteDrawer";
import { Button } from "@/components/ui/Button";
import { CoinMark } from "@/components/ui/CoinMark";
import { CompanyMark } from "@/components/ui/CompanyMark";
import type { ExitPosition, PriceRead } from "@/lib/exitWatch/types";
import type { RunFailure } from "@/lib/exitWatch/useExitWatch";
import { positionLabel, shortMint, TOLERANCE_PRESETS } from "@/lib/exitWatch/present";
import { formatRelativeTime, formatTimestamp } from "@/lib/format";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   Pieces Exit Watch's panels share: a source and its time, a failure in
   words, a position's mark and name.
--------------------------------------------------------------------------- */

/** CoinGecko's page for its API — the attribution its guidelines ask for beside its data. */
export const COINGECKO_API_URL = "https://www.coingecko.com/en/api";
export const GECKOTERMINAL_URL = "https://www.geckoterminal.com";
export const JUPITER_URL = "https://jup.ag";
/** CoinGecko's attribution guide, linked beside its data as the playbook asks. */
export const COINGECKO_ATTRIBUTION_URL = "https://brand.coingecko.com/resources/attribution-guide";

/** "CoinGecko · 12s ago", the name linked, the exact time on hover. Nothing relative before the clock hydrates. */
export function SourceLine({
  name,
  href,
  at,
  now,
  detail,
  subject,
  className,
}: {
  name: string;
  href: string;
  at: string | null;
  now: number | null;
  detail?: string;
  /** What the figure is of, when a list names several: "GOAT", "USDC". */
  subject?: string;
  className?: string;
}) {
  const t = useT();
  return (
    <span className={cn("type-label text-text-muted", className)}>
      {subject !== undefined && <span className="text-text-secondary">{subject} · </span>}
      <a href={href} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-text-secondary hover:underline">
        {name}
      </a>
      {detail !== undefined && <> · {detail}</>}
      {at !== null && now !== null && (
        <>
          {" · "}
          <time dateTime={at} title={formatTimestamp(at, t.locale)}>
            {formatRelativeTime(at, now, t.locale)}
          </time>
        </>
      )}
    </span>
  );
}

/** The source line for a CoinGecko price: which read it was, and when it was observed. */
export function PriceSourceLine({ read, now, subject, className }: { read: PriceRead; now: number | null; subject?: string; className?: string }) {
  const t = useT();
  return (
    <SourceLine
      name="CoinGecko"
      href={read.basis === "onchain" ? GECKOTERMINAL_URL : COINGECKO_API_URL}
      detail={read.basis === "aggregate" ? t("aggregated price") : t("on-chain price")}
      at={read.observedAt}
      now={now}
      subject={subject}
      className={className}
    />
  );
}

/** A failed run, in words: what happened and what to do. */
export function failureText(failure: RunFailure, t: ReturnType<typeof useT>): { title: string; body: string } {
  switch (failure.code) {
    case "rate_limited":
      return { title: t("Too many checks right now"), body: t("Exit Watch limits how often it asks Jupiter. Wait a minute, then run it again.") };
    case "unauthorized":
      return { title: t("Sign in to check your holdings"), body: t("Your own positions are read from your signed-in wallet. The samples work without signing in.") };
    case "no_wallet":
      return { title: t("No Solana wallet on this account"), body: t("Exit Watch reads a Solana wallet. Link one, then try again.") };
    case "not_held":
      return { title: t("This wallet doesn't hold that token"), body: t("The balance may have changed since the list was read. Scan your wallet again.") };
    case "already_usdc":
      return { title: t("This is already USDC"), body: t("Exit Watch measures the cost of selling into USDC, so there is nothing to check.") };
    case "invalid_mint":
      return { title: t("That isn't a Solana token address"), body: t("Open a holding from your wallet scan or Portfolio instead.") };
    case "unknown_sample":
      return { title: t("There is no sample by that name"), body: t("Pick one of the samples below.") };
    case "invalid_tolerance":
      return { title: t("Check the tolerance"), body: t("Use 0 to 10,000 basis points, with at most four decimal places.") };
    case "rpc_unconfigured":
      return { title: t("Solana isn't configured here"), body: t("This deployment cannot read the chain, so it cannot size a position.") };
    case "mint_unreadable":
    case "chain_unavailable":
      return { title: t("The Solana network couldn't be read"), body: t("Nothing was quoted. Try again in a moment.") };
    case "network":
      return { title: t("Exit Watch couldn't be reached"), body: t("Check your connection, then try again.") };
    default:
      return { title: t("The check couldn't be completed"), body: t("Nothing was quoted. Try again in a moment.") };
  }
}

export function FailureCard({ failure, onRetry, action }: { failure: RunFailure; onRetry?: () => void; action?: React.ReactNode }) {
  const t = useT();
  const { title, body } = failureText(failure, t);
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-card border border-negative/40 bg-surface-raised p-4">
      <p className="type-body-sm font-medium text-negative">{title}</p>
      <p className="type-label text-text-secondary">{body}</p>
      <div className="flex flex-wrap gap-2">
        {onRetry !== undefined && failure.code !== "unauthorized" && failure.code !== "already_usdc" && failure.code !== "invalid_mint" && (
          <Button size="sm" onClick={onRetry}>
            <RefreshCw size={13} strokeWidth={1.5} aria-hidden />
            {t("Try again")}
          </Button>
        )}
        {action}
      </div>
    </div>
  );
}

/** A position's mark: a verified token's logo, the company's for a tokenized share, or a plain mark for one named by address. */
export function PositionMark({ position, logo, size = 32 }: { position: Pick<ExitPosition, "symbol" | "verified" | "mint" | "shareTicker">; logo?: { logo: string | null; fallbackLogo: string | null }; size?: number }) {
  /* A tokenized share wears its company's mark, as on the Tokenized stocks page. */
  if (position.verified && position.shareTicker !== undefined) return <CompanyMark ticker={position.shareTicker} size={size} />;
  /* An unverified token never borrows a real one's artwork. */
  return (
    <CoinMark
      symbol={position.verified && position.symbol !== null ? position.symbol : "?"}
      logo={position.verified ? (logo?.logo ?? null) : null}
      fallbackLogo={position.verified ? (logo?.fallbackLogo ?? null) : null}
      size={size}
    />
  );
}

/** The name line: a verified name, or the address with an Unverified label that explains itself. */
export function PositionName({ position, className }: { position: Pick<ExitPosition, "symbol" | "name" | "verified" | "mint">; className?: string }) {
  const t = useT();
  if (position.verified) {
    return (
      <span className={cn("min-w-0 truncate", className)} title={position.name ?? position.symbol ?? position.mint}>
        {position.name ?? positionLabel(position)}
      </span>
    );
  }
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5", className)}>
      <span className="type-mono-addr truncate" title={position.mint}>
        {shortMint(position.mint)}
      </span>
      <Tip openOnTap label={t("Not on Elyra's or Jupiter's verified lists, so it is named by its address. Check the mint before acting on it.")}>
        <span tabIndex={0} className="type-label shrink-0 rounded-chip border border-border-subtle px-1 text-text-muted">
          {t("Unverified")}
        </span>
      </Tip>
    </span>
  );
}

/** A tolerance in basis points, with the common presets beside it. `info` says what it is held against. */
export function ToleranceField({
  id,
  value,
  onChange,
  valid,
  disabled,
  info,
  note,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  valid: boolean;
  disabled: boolean;
  info: string;
  /** A line under the field — what changing it does. */
  note?: React.ReactNode;
}) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
      <label className="flex flex-col gap-1">
        <span className="type-label flex items-center gap-1 text-text-muted">
          {t("Tolerance")}
          <InfoTip text={info} />
        </span>
        <span className="relative">
          <input
            inputMode="decimal"
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            aria-invalid={!valid}
            aria-describedby={valid ? undefined : `${id}-error`}
            className={cn(
              "type-data h-[var(--control-h)] w-28 rounded-control border bg-surface-base pl-2.5 pr-10 text-text-primary tabular-nums outline-none",
              "focus-visible:border-accent",
              valid ? "border-border-strong" : "border-negative",
            )}
          />
          <span aria-hidden className="type-label pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-text-muted">
            {t("bps")}
          </span>
        </span>
      </label>
      <div className="flex gap-1" role="group" aria-label={t("Common tolerances")}>
        {TOLERANCE_PRESETS.map((preset) => (
          <Button key={preset} size="xs" variant={Number(value) === Number(preset) ? "quiet" : "ghost"} aria-pressed={Number(value) === Number(preset)} onClick={() => onChange(preset)} disabled={disabled}>
            {t("{value} bps", { value: preset })}
          </Button>
        ))}
      </div>
      {!valid && (
        <p id={`${id}-error`} className="type-label w-full text-negative">
          {t("Use 0 to 10,000 basis points, with at most four decimal places.")}
        </p>
      )}
      {valid && note !== undefined && <p className="type-label w-full text-text-muted">{note}</p>}
    </div>
  );
}

/** "Checked 12s ago" — and after a minute, a nudge to run again before acting. */
export function CheckedAt({ at, now }: { at: string; now: number }) {
  const t = useT();
  const age = Math.max(0, Math.round((now - Date.parse(at)) / 1000));
  /* Quotes go old fast: after a minute the figures say so. */
  return age < 60 ? <>{t("Checked {seconds}s ago", { seconds: age })}</> : <span className="text-caution">{t("Checked {minutes} min ago. Quotes move: run it again before acting.", { minutes: Math.floor(age / 60) })}</span>;
}

/**
 * The foot of a result: one line of attribution and what the figures are,
 * with every source and its time folded under "Sources". Each figure above
 * already names its own source beside it, so the list is there to audit,
 * not to read first.
 */
export function SourcesFooter({ attribution, note, children }: { attribution: string; note: string; children: React.ReactNode }) {
  const t = useT();
  return (
    <footer className="flex flex-col gap-2 border-t border-border-subtle pt-3">
      <p className="type-label text-text-muted">
        {note}{" "}
        <a href={COINGECKO_API_URL} target="_blank" rel="noopener noreferrer" className="text-text-secondary underline underline-offset-2 hover:text-text-primary">
          {attribution}
        </a>
        {" · "}
        <a href={COINGECKO_ATTRIBUTION_URL} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-text-secondary hover:underline">
          {t("Attribution guide")}
        </a>
      </p>
      <details className="group">
        <summary className="type-label inline-flex cursor-pointer list-none items-center gap-1 rounded-chip text-text-secondary hover:text-text-primary [&::-webkit-details-marker]:hidden">
          <ChevronRight size={13} strokeWidth={1.5} aria-hidden className="transition-transform group-open:rotate-90" />
          {t("Sources")}
        </summary>
        <ul className="mt-1.5 flex flex-col gap-1 pl-4">{children}</ul>
      </details>
    </footer>
  );
}
