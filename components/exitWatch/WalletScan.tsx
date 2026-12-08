"use client";

import { ChevronRight, RefreshCw, ScanLine, Wallet } from "lucide-react";
import { useElyraAuth } from "@/components/providers/PrivyClientProvider";
import { useBalancesHidden } from "@/components/portfolio/primitives";
import { Tip } from "@/components/shell/RouteDrawer";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ShortfallCell } from "@/components/exitWatch/ExitTable";
import { COINGECKO_API_URL, COINGECKO_ATTRIBUTION_URL, FailureCard, JUPITER_URL, PositionMark, PriceSourceLine, SourceLine } from "@/components/exitWatch/parts";
import { DEFAULT_TOLERANCE_BPS } from "@/lib/exitWatch/engine";
import { formatTokenAmount, formatTolerance, positionLabel, toNumber } from "@/lib/exitWatch/present";
import type { ExitPosition, ExitScan, ScanRow, ScanState } from "@/lib/exitWatch/types";
import type { RunState } from "@/lib/exitWatch/useExitWatch";
import { useTickerLogos } from "@/lib/market/tickerLogos";
import { formatUsd } from "@/lib/format";
import { useT } from "@/lib/i18n/client";
import { useSecond } from "@/lib/useClock";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   The wallet scan: up to five Solana holdings, each quoted for a full exit,
   worst first.

   Each row stands alone. There is no total: routes share liquidity, so five
   exits added together are not what leaving all five would cost. A holding
   CoinGecko cannot price, or Jupiter cannot route, keeps its place with a
   label that says which. Opening a row runs that holding's full curve.
--------------------------------------------------------------------------- */

const MASK = "▒▒▒▒▒▒";

export function WalletScan({
  state,
  onScan,
  onOpen,
}: {
  state: RunState<ExitScan>;
  onScan: () => void;
  onOpen: (position: ExitPosition) => void;
}) {
  const t = useT();
  const auth = useElyraAuth();
  const now = useSecond();
  const scan = state.data;
  const running = state.status === "running";

  if (!auth.ready) {
    return <div className="h-40 animate-pulse rounded-card border border-border-subtle bg-surface-raised" aria-hidden />;
  }
  if (!auth.authenticated) {
    return (
      <EmptyState
        icon={Wallet}
        title={t("Sign in to scan your wallet")}
        body={t("Exit Watch quotes a full exit for up to five of your Solana holdings and ranks them by what leaving would cost. The demo works without signing in.")}
        action={
          <Button variant="accent" onClick={auth.login} disabled={!auth.available}>
            {t("Sign in")}
          </Button>
        }
        className="rounded-card border border-dashed border-border-subtle"
      />
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-3" aria-busy={running}>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant={scan === null ? "accent" : "quiet"} onClick={onScan} disabled={running}>
          {running ? <RefreshCw size={14} strokeWidth={1.5} aria-hidden className="animate-spin" /> : <ScanLine size={14} strokeWidth={1.5} aria-hidden />}
          {running ? t("Scanning…") : scan === null ? t("Scan wallet") : t("Scan again")}
        </Button>
        <span className="type-label text-text-muted">
          {running
            ? t("Reading balances, then one full-exit quote per holding")
            : t("Up to five holdings per scan, at a tolerance of {value} bps", { value: formatTolerance(scan?.tolerance.bps ?? DEFAULT_TOLERANCE_BPS) })}
        </span>
      </div>

      {state.status === "failed" && state.failure !== null && <FailureCard failure={state.failure} onRetry={onScan} />}

      {scan === null && running && (
        <div className="flex flex-col gap-2" role="status">
          <span className="sr-only">{t("Scanning…")}</span>
          {[0, 1, 2].map((index) => (
            <div key={index} className="h-16 animate-pulse rounded-card border border-border-subtle bg-surface-raised" />
          ))}
        </div>
      )}

      {scan === null && !running && state.status !== "failed" && (
        <p className="type-body-sm rounded-card border border-dashed border-border-subtle p-4 text-text-secondary">
          {t("A scan reads your wallet's balances and asks Jupiter what it would pay in USDC for each whole holding. Quotes only: nothing is signed or sent.")}
        </p>
      )}

      {scan !== null && <ScanResult scan={scan} now={now} running={running} onOpen={onOpen} onRetry={onScan} />}
    </div>
  );
}

function ScanResult({ scan, now, running, onOpen, onRetry }: { scan: ExitScan; now: number | null; running: boolean; onOpen: (position: ExitPosition) => void; onRetry: () => void }) {
  const t = useT();
  const symbols = [...scan.rows.map((row) => row.position), ...scan.others.map((other) => other.position)]
    .filter((position) => position.verified && position.symbol !== null)
    .map((position) => position.symbol as string);
  const logos = useTickerLogos(symbols);

  if (scan.rows.length === 0 && scan.others.length === 0) {
    return (
      <EmptyState
        icon={Wallet}
        title={t("Nothing here to exit")}
        body={t("This wallet holds no SOL above the fee reserve and no token besides USDC. Try a sample in the demo.")}
        className="rounded-card border border-dashed border-border-subtle"
      />
    );
  }

  const failed = scan.rows.filter((row) => row.state === "unavailable").length;
  return (
    <div className={cn("flex flex-col gap-3 transition-opacity", running && "opacity-60")}>
      {(scan.status !== "complete" || scan.reference.error !== null) && (
        <div role="status" className="flex items-start gap-2 rounded-card border border-caution/40 bg-surface-raised p-3">
          <p className="type-label flex-1 text-text-secondary">
            {scan.reference.error !== null
              ? t("CoinGecko couldn't be read, so no holding has a shortfall this time.")
              : failed > 0
                ? t("{count} of {total} quotes couldn't be asked. The other rows stand on their own.", { count: failed, total: scan.rows.length })
                : t("Some figures are missing this time. The rows say which.")}
          </p>
          <Button size="xs" onClick={onRetry} disabled={running}>
            {t("Retry")}
          </Button>
        </div>
      )}

      <ol className="flex flex-col gap-1.5" aria-label={t("Holdings by exit cost, worst first")}>
        {scan.rows.map((row) => (
          <li key={row.position.mint}>
            <ScanRowItem row={row} toleranceBps={scan.tolerance.bps} logo={row.position.verified && row.position.symbol !== null ? logos(row.position.symbol) : undefined} onOpen={onOpen} />
          </li>
        ))}
      </ol>
      <p className="type-label text-text-muted">{t("Each row is its own exit. Routes share liquidity, so the rows are not added up.")}</p>

      {scan.others.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h3 className="type-label text-text-muted">
            {scan.others.length === 1 ? t("One more holding, not quoted in this scan") : t("{count} more holdings, not quoted in this scan", { count: scan.others.length })}
          </h3>
          <ul className="flex flex-col divide-y divide-border-subtle rounded-card border border-border-subtle">
            {scan.others.map((other) => (
              <li key={other.position.mint}>
                <OtherRow position={other.position} referenceUsd={other.referenceUsd} logo={other.position.verified && other.position.symbol !== null ? logos(other.position.symbol) : undefined} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="flex flex-col gap-1 border-t border-border-subtle pt-3">
        <h3 className="type-label text-text-muted">{t("Sources")}</h3>
        <SourceLine name={scan.sources.balance.name} href={scan.sources.balance.url} detail={t("wallet balances, in base units")} at={scan.balanceReadAt} now={now} />
        <SourceLine name="CoinGecko" href={COINGECKO_API_URL} detail={t("prices, read in one batch")} at={scan.reference.fetchedAt} now={now} />
        {scan.usdc !== null && (
          <PriceSourceLine read={scan.usdc} now={now} subject={t("USDC")} />
        )}
        <SourceLine name="Jupiter" href={JUPITER_URL} detail={t("one quote-only order per holding")} at={scan.checkedAt} now={now} />
        <p className="type-label text-text-muted">
          <a href={COINGECKO_API_URL} target="_blank" rel="noopener noreferrer" className="text-text-secondary underline underline-offset-2 hover:text-text-primary">
            {t("Price data by CoinGecko")}
          </a>
          {" · "}
          <a href={COINGECKO_ATTRIBUTION_URL} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-text-secondary hover:underline">
            {t("Attribution guide")}
          </a>
        </p>
      </footer>
    </div>
  );
}

function stateLabel(state: ScanState, t: ReturnType<typeof useT>): string | null {
  switch (state) {
    case "stale_reference":
      return t("CoinGecko price too old");
    case "unpriced":
      return t("No CoinGecko price");
    case "no_route":
      return t("No route for the whole holding");
    case "unavailable":
      return t("Quote unavailable");
    default:
      return null;
  }
}

function stateHelp(state: ScanState, t: ReturnType<typeof useT>): string | null {
  switch (state) {
    case "stale_reference":
      return t("Jupiter quoted it, but CoinGecko's price is more than 15 minutes old, so the gap is not judged.");
    case "unpriced":
      return t("Jupiter quoted it, but CoinGecko has no price for it, so there is nothing to measure the quote against.");
    case "no_route":
      return t("Jupiter found no route to USDC for the whole holding. Open it to see whether smaller sizes route.");
    case "unavailable":
      return t("The quote couldn't be asked this time (a rate limit or an outage). Scan again in a minute.");
    default:
      return null;
  }
}

function ScanRowItem({ row, toleranceBps, logo, onOpen }: { row: ScanRow; toleranceBps: string; logo?: { logo: string | null; fallbackLogo: string | null }; onOpen: (position: ExitPosition) => void }) {
  const t = useT();
  const hidden = useBalancesHidden();
  const label = stateLabel(row.state, t);
  const help = stateHelp(row.state, t);
  const unit = positionLabel(row.position);
  const proceeds = row.step.quote === null ? null : toNumber(row.step.quote.outAmountDecimal);
  /* The whole card opens the check (a button stretched under it); the figure's explanation sits above that button, so a tap on it opens the tip instead — never an interactive element inside another. */
  return (
    <div className="relative flex min-w-0 items-center gap-3 rounded-card border border-border-subtle bg-surface-raised p-3 transition-colors duration-[var(--dur-fast)] ease-brand hover:border-border-strong hover:bg-surface-hover">
      <button type="button" onClick={() => onOpen(row.position)} className="absolute inset-0 rounded-card" aria-label={t("Open the exit check for {name}", { name: unit })} />
      <PositionMark position={row.position} logo={logo} size={28} />
      <span className="pointer-events-none flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <span className="type-body-sm min-w-0 truncate font-medium text-text-primary">{unit}</span>
          {row.position.native && <span className="type-label text-text-muted">{t("native")}</span>}
        </span>
        {!row.position.verified && (
          <span className="type-label text-text-muted">{t("Unverified · named by its address")}</span>
        )}
        <span className="type-label text-text-muted tabular-nums">
          {hidden ? MASK : t("{amount} {unit}", { amount: formatTokenAmount(row.position.amountDecimal, row.position.decimals), unit })}
          {proceeds !== null && <> · {hidden ? MASK : t("{value} USDC", { value: proceeds.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })}</>}
        </span>
      </span>
      <span className="type-data-sm relative z-10 flex shrink-0 flex-col items-end gap-0.5 text-right">
        {label === null ? (
          <ShortfallCell step={row.step} toleranceBps={toleranceBps} />
        ) : (
          <Tip openOnTap label={help}>
            <span tabIndex={0} className="type-label max-w-[14ch] text-balance text-text-secondary underline decoration-dotted underline-offset-2">
              {label}
            </span>
          </Tip>
        )}
        <span className="type-label pointer-events-none text-text-muted">{t("full exit")}</span>
      </span>
      <ChevronRight size={14} strokeWidth={1.5} aria-hidden className="pointer-events-none shrink-0 text-text-muted" />
    </div>
  );
}

function OtherRow({ position, referenceUsd, logo, onOpen }: { position: ExitPosition; referenceUsd: string | null; logo?: { logo: string | null; fallbackLogo: string | null }; onOpen: (position: ExitPosition) => void }) {
  const t = useT();
  const hidden = useBalancesHidden();
  const unit = positionLabel(position);
  return (
    <button
      type="button"
      onClick={() => onOpen(position)}
      className="flex w-full min-w-0 items-center gap-3 px-3 py-2 text-left transition-colors duration-[var(--dur-fast)] ease-brand hover:bg-surface-hover"
      aria-label={t("Open the exit check for {name}", { name: unit })}
    >
      <PositionMark position={position} logo={logo} size={20} />
      <span className="type-body-sm min-w-0 flex-1 truncate text-text-primary">{unit}</span>
      <span className="type-label shrink-0 text-text-muted tabular-nums">
        {referenceUsd === null ? t("No CoinGecko price") : hidden ? MASK : formatUsd(toNumber(referenceUsd) ?? 0)}
      </span>
      <ChevronRight size={14} strokeWidth={1.5} aria-hidden className="shrink-0 text-text-muted" />
    </button>
  );
}
