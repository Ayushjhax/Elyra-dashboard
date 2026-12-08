"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, ArrowLeftRight, Bookmark, BookmarkCheck, Play, RefreshCw } from "lucide-react";
import { InfoTip, Tip } from "@/components/shell/RouteDrawer";
import { Button } from "@/components/ui/Button";
import { useElyraAuth } from "@/components/providers/PrivyClientProvider";
import { useBalancesHidden } from "@/components/portfolio/primitives";
import { ExitCurve } from "@/components/exitWatch/ExitCurve";
import { ExitTable } from "@/components/exitWatch/ExitTable";
import { History } from "@/components/exitWatch/History";
import { PoolEvidence } from "@/components/exitWatch/PoolEvidence";
import { WatchSize } from "@/components/exitWatch/WatchSize";
import { SellSize } from "@/components/exitWatch/SellSize";
import { ShareReference } from "@/components/exitWatch/ShareReference";
import {
  CheckedAt,
  COINGECKO_API_URL,
  COINGECKO_ATTRIBUTION_URL,
  FailureCard,
  JUPITER_URL,
  PositionMark,
  PositionName,
  PriceSourceLine,
  SourceLine,
  ToleranceField,
} from "@/components/exitWatch/parts";
import { DEFAULT_TOLERANCE_BPS, parseTolerance, REFERENCE_STALE_MS } from "@/lib/exitWatch/engine";
import {
  checkBody,
  formatBps,
  formatTokenAmount,
  formatTolerance,
  headlineStep,
  isAboveReference,
  positionLabel,
  selectionKey,
  sharesLabel,
  sizeBuyHref,
  toNumber,
  type Selection,
} from "@/lib/exitWatch/present";
import type { ExitCheck, ExitPosition, ExitStep, PassingGap, SealedExitCheck } from "@/lib/exitWatch/types";
import { useExitCheck, useSaveCheck, useSavedChecks, type RunFailure, type SaveState } from "@/lib/exitWatch/useExitWatch";
import { useTickerLogos } from "@/lib/market/tickerLogos";
import { formatUsd } from "@/lib/format";
import { useT } from "@/lib/i18n/client";
import { useSecond } from "@/lib/useClock";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   One position's exit check: what selling it into USDC would cost now, at
   every tested size.

   The summary leads with the full exit — CoinGecko's value for the whole
   position, what Jupiter would pay for it, the gap in basis points, the
   tolerance, and the largest tested size that stays inside it — each figure
   beside its source and how old it is. The curve shows the shape; the table
   gives every number exactly.

   It runs only when asked: "Run exit check" is the primary action, and an
   explicit click elsewhere (a scan row, Portfolio) arrives with `autoRun`.
   A quote above CoinGecko's price is shown as what it is — the quote beats
   the reference — never as a negative cost.

   Below the figures, the pool evidence: where the liquidity sits, as
   CoinGecko reports it, with any recorded adds and removes. A signed-in
   person can save a check (the server stores only its own sealed result)
   and open the position's History to compare saved checks before and
   after. A signed-out sample is never saved.
--------------------------------------------------------------------------- */

/** What the header shows before a check comes back: enough to name the position. */
export type PositionPreview = Pick<ExitPosition, "kind" | "mint" | "native" | "symbol" | "name" | "verified"> &
  Partial<Pick<ExitPosition, "decimals" | "amountDecimal" | "illustrative">>;

const MASK = "▒▒▒▒▒▒";

export function ExitCheckPanel({
  selection,
  preview,
  autoRun,
  onAutoRunDone,
  onBack,
  backLabel,
}: {
  selection: Selection;
  preview: PositionPreview;
  /** Run at once: set only when the person clicked to open this check. */
  autoRun: boolean;
  onAutoRunDone: () => void;
  onBack: () => void;
  backLabel: string;
}) {
  const t = useT();
  const auth = useElyraAuth();
  const now = useSecond();
  const hidden = useBalancesHidden();
  const key = selectionKey(selection);
  const { state, run } = useExitCheck(key);
  const [view, setView] = useState<"check" | "history">("check");
  const [tolerance, setTolerance] = useState(DEFAULT_TOLERANCE_BPS);
  const toleranceValid = parseTolerance(tolerance) !== null;
  const needsSession = selection.kind === "mint";
  const signedOut = needsSession && auth.ready && !auth.authenticated;
  const check = state.data;
  const position: PositionPreview = check?.position ?? preview;
  const masked = hidden && position.kind === "holding";
  const logos = useTickerLogos(position.verified && position.symbol !== null ? [position.symbol] : []);
  const logo = position.verified && position.symbol !== null ? logos(position.symbol) : undefined;
  const history = useSavedChecks(position.mint, auth.authenticated && view === "history");
  const saving = useSaveCheck(check);

  const start = () => {
    if (!toleranceValid || state.status === "running") return;
    if (needsSession && !auth.authenticated) {
      auth.login();
      return;
    }
    void run(checkBody(selection, tolerance.trim()));
  };

  /* An explicit click elsewhere asked for this check: run it once, when the
     session is known. The panel is keyed by selection, so the ref is per
     selection, and it survives strict mode's second effect pass — a reload
     or a re-render never spends a second set of quotes. */
  const consumed = useRef(false);
  useEffect(() => {
    if (!autoRun || consumed.current) return;
    if (needsSession && !auth.ready) return;
    consumed.current = true;
    onAutoRunDone();
    if (needsSession && !auth.authenticated) return;
    void run(checkBody(selection, DEFAULT_TOLERANCE_BPS));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fires when the session settles; the selection is fixed for this panel's life
  }, [auth.ready, auth.authenticated, autoRun]);

  const running = state.status === "running";
  /* The verdicts were decided on the server at the tolerance sent; a new one needs a new run. */
  const staleTolerance = check !== null && toleranceValid && Number(tolerance) !== Number(check.tolerance.bps);

  return (
    <div className="@container flex min-w-0 flex-col gap-4" aria-busy={running}>
      <button
        type="button"
        onClick={onBack}
        className="type-label inline-flex items-center gap-1.5 self-start rounded-chip text-text-secondary hover:text-text-primary"
      >
        <ArrowLeft size={13} strokeWidth={1.5} aria-hidden />
        {backLabel}
      </button>

      <PositionHeader position={position} check={check} now={now} masked={masked} logo={logo} />

      <ViewSwitch view={view} onView={setView} />

      {view === "history" && (
        <div id="exit-view-history" role="tabpanel" aria-labelledby="exit-tab-history" className="@container flex min-w-0 flex-col gap-4">
          <History
            state={history.state}
            unit={{ symbol: position.symbol, mint: position.mint, verified: position.verified, decimals: check?.position.decimals ?? position.decimals ?? 9 }}
            now={now}
            hidden={hidden}
            signedIn={auth.authenticated}
            onSignIn={auth.login}
            onRetry={() => void history.refresh()}
            onDelete={history.remove}
          />
        </div>
      )}

      {view === "check" && (
        <div id="exit-view-check" role="tabpanel" aria-labelledby="exit-tab-check" className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-3 rounded-card border border-border-subtle bg-surface-raised p-3">
            <ToleranceField
              id="exit-tolerance"
              value={tolerance}
              onChange={setTolerance}
              valid={toleranceValid}
              disabled={running}
              info={t("The most you would give up against CoinGecko's price to leave, in basis points. 100 bps is 1%.")}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="accent" onClick={start} disabled={!toleranceValid || running || (needsSession && !auth.ready)}>
                {running ? <RefreshCw size={14} strokeWidth={1.5} aria-hidden className="animate-spin" /> : <Play size={14} strokeWidth={1.5} aria-hidden />}
                {running ? t("Checking…") : signedOut ? t("Sign in to run") : check === null ? t("Run exit check") : t("Run again")}
              </Button>
              <span className="type-label text-text-muted" aria-live="polite">
                {running
                  ? t("Asking Jupiter for a quote at each size")
                  : staleTolerance
                    ? t("Run again to judge these quotes at the new tolerance.")
                    : check !== null && now !== null
                      ? <CheckedAt at={check.checkedAt} now={now} />
                      : t("Live quotes, nothing to sign")}
              </span>
            </div>
            {check !== null && !running && (
              <SaveControl check={check} state={saving.state} signedIn={auth.authenticated} onSave={() => void saving.save()} onSignIn={auth.login} onHistory={() => setView("history")} />
            )}
            <Link
              href={sizeBuyHref(selection)}
              scroll={false}
              className="type-label inline-flex items-center gap-1.5 self-start rounded-chip text-text-secondary underline-offset-2 hover:text-text-primary hover:underline"
            >
              <ArrowLeftRight size={13} strokeWidth={1.5} aria-hidden />
              {t("Size a buy of {unit}: the cost of a round trip", { unit: positionLabel(position) })}
            </Link>
          </div>

          {state.status === "failed" && state.failure !== null && (
            <FailureCard
              failure={state.failure}
              onRetry={start}
              action={
                state.failure.code === "unauthorized" ? (
                  <Button variant="accent" size="sm" onClick={auth.login} disabled={!auth.available}>
                    {t("Sign in")}
                  </Button>
                ) : undefined
              }
            />
          )}

          {check === null && running && <LoadingResult />}
          {check === null && !running && state.status !== "failed" && <Explainer signedOut={signedOut} illustrative={position.kind === "sample"} />}
          {/* The sizes already watched of this holding, before any check is run. */}
          {check === null && selection.kind === "mint" && auth.authenticated && !running && <WatchSize check={null} mint={selection.mint} now={now} masked={masked} />}

          {check !== null && (
            <div className={cn("flex flex-col gap-4 transition-opacity", running && "opacity-60")}>
              <Banners check={check} now={now} onRetry={start} retrying={running} />
              <Summary check={check} now={now} masked={masked} />
              <section className="flex flex-col gap-2" aria-label={t("Shortfall by exit size")}>
                <ExitCurve
                  steps={check.steps}
                  toleranceBps={check.tolerance.bps}
                  passingAmount={check.passing?.amount ?? null}
                  decimals={check.position.decimals}
                  unit={positionLabel(check.position)}
                  masked={masked}
                />
              </section>
              <section className="flex flex-col gap-2">
                <h3 className="type-label text-text-muted">{t("Every tested size")}</h3>
                <ExitTable steps={check.steps} decimals={check.position.decimals} outputDecimals={check.output.decimals} unit={positionLabel(check.position)} toleranceBps={check.tolerance.bps} masked={masked} />
              </section>
              <ShareReference check={check} now={now} masked={masked} />
              <SellSize check={check} masked={masked} />
              {selection.kind === "mint" && check.position.kind === "holding" && auth.authenticated && (
                <WatchSize check={check} mint={selection.mint} now={now} masked={masked} />
              )}
              <PoolEvidence pools={check.pools} position={check.position} now={now} source={check.sources.pools} />
              <Sources check={check} now={now} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Check and History, as tabs: the live check, and this position's saved checks. */
function ViewSwitch({ view, onView }: { view: "check" | "history"; onView: (view: "check" | "history") => void }) {
  const t = useT();
  const tabs: ["check" | "history", string][] = [
    ["check", t("Check")],
    ["history", t("History")],
  ];
  return (
    <div role="tablist" aria-label={t("Exit check views")} className="grid grid-cols-2 gap-1 self-start rounded-control border border-border-subtle bg-surface-raised p-0.5">
      {tabs.map(([id, label]) => (
        <button
          key={id}
          id={`exit-tab-${id}`}
          type="button"
          role="tab"
          aria-selected={view === id}
          aria-controls={`exit-view-${id}`}
          onClick={() => onView(id)}
          className={cn(
            "type-label h-8 min-w-24 rounded-chip px-3 transition-colors",
            view === id ? "bg-surface-hover text-text-primary" : "text-text-secondary hover:text-text-primary",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function saveFailureText(failure: RunFailure, t: ReturnType<typeof useT>): string {
  switch (failure.code) {
    case "expired":
      return t("This check is too old to save. Run it again, then save the new one.");
    case "history_full":
      return t("Your history for Exit Watch is full. Delete older saved checks to save new ones.");
    case "unconfigured":
      return t("Saved checks aren't set up on this server yet.");
    case "invalid_seal":
      return t("This check couldn't be verified as Elyra's own result, so it wasn't saved. Run it again.");
    case "rate_limited":
      return t("Too many saves. Try again in a minute.");
    case "unauthorized":
      return t("Sign in again to save this check.");
    default:
      return t("The check couldn't be saved. Try again.");
  }
}

/** Saving the check on screen: only the server's sealed result, only for a signed-in account. */
function SaveControl({
  check,
  state,
  signedIn,
  onSave,
  onSignIn,
  onHistory,
}: {
  check: SealedExitCheck;
  state: SaveState;
  signedIn: boolean;
  onSave: () => void;
  onSignIn: () => void;
  onHistory: () => void;
}) {
  const t = useT();
  if (!signedIn) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" onClick={onSignIn}>
          <Bookmark size={13} strokeWidth={1.5} aria-hidden />
          {t("Sign in to save")}
        </Button>
        <span className="type-label text-text-muted">{t("Saved checks can be compared over time. Signed out, nothing is stored.")}</span>
      </div>
    );
  }
  if (check.seal === null) return <p className="type-label text-text-muted">{t("Saving checks isn't available on this server.")}</p>;
  if (typeof check.seal !== "string") return <p className="type-label text-text-muted">{t("Your account couldn't be read just now, so this check can't be saved. Run it again shortly.")}</p>;
  const done = state.status === "saved" || state.status === "existing";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" onClick={onSave} disabled={state.status === "saving" || done}>
        {done ? <BookmarkCheck size={13} strokeWidth={1.5} aria-hidden /> : state.status === "saving" ? <RefreshCw size={13} strokeWidth={1.5} aria-hidden className="animate-spin" /> : <Bookmark size={13} strokeWidth={1.5} aria-hidden />}
        {state.status === "saved" ? t("Saved to history") : state.status === "existing" ? t("Already in your history") : state.status === "saving" ? t("Saving…") : t("Save to history")}
      </Button>
      {done && (
        <Button size="sm" variant="ghost" onClick={onHistory}>
          {t("Open history")}
        </Button>
      )}
      <span className="type-label text-text-muted" aria-live="polite">
        {state.status === "failed" && state.failure !== null ? <span className="text-negative">{saveFailureText(state.failure, t)}</span> : done ? null : t("Saves these exact figures, as Elyra computed them.")}
      </span>
    </div>
  );
}

function PositionHeader({
  position,
  check,
  now,
  masked,
  logo,
}: {
  position: PositionPreview;
  check: ExitCheck | null;
  now: number | null;
  masked: boolean;
  logo?: { logo: string | null; fallbackLogo: string | null };
}) {
  const t = useT();
  const full = check?.position ?? null;
  const unit = positionLabel(position);
  const amount = full?.amountDecimal ?? position.amountDecimal ?? null;
  const decimals = full?.decimals ?? position.decimals ?? 9;
  return (
    <header className="flex min-w-0 items-start gap-3">
      <PositionMark position={position} logo={logo} size={36} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="type-h2 min-w-0 truncate text-text-primary">{unit}</h2>
          {position.kind === "sample" ? (
            <Tip openOnTap label={t("An illustrative quantity, not anyone's holding. The prices and quotes behind it are live.")}>
              <span tabIndex={0} className="type-label rounded-chip border border-accent-quiet px-1.5 text-text-primary">
                {t("Sample size")}
              </span>
            </Tip>
          ) : (
            <span className="type-label rounded-chip border border-border-subtle px-1.5 text-text-secondary">{t("Your wallet")}</span>
          )}
        </div>
        <PositionName position={position} className="type-body-sm text-text-secondary" />
        {amount !== null && (
          <p className="type-data-sm text-text-secondary">
            {position.kind === "sample"
              ? t("{amount} {unit} (sample size)", { amount: formatTokenAmount(amount, decimals), unit })
              : t("{amount} {unit} to sell", { amount: masked ? MASK : formatTokenAmount(amount, decimals), unit })}
          </p>
        )}
        {full !== null && full.kind === "holding" && (
          <p className="type-label text-text-muted">
            {full.reservedAmount !== null && full.native
              ? t("{reserve} SOL is kept back for network fees and the USDC account.", { reserve: formatTokenAmount(full.reservedAmount, 9) })
              : full.heldAmount !== null
                ? t("One swap can spend {amount} of the {held} held.", { amount: masked ? MASK : formatTokenAmount(full.amountDecimal, full.decimals), held: masked ? MASK : formatTokenAmount(full.heldAmount, full.decimals) })
                : null}
            {full.balanceReadAt !== null && check !== null && (
              <>
                {" "}
                <SourceLine name={check.sources.balance?.name ?? "Solana"} href={check.sources.balance?.url ?? "https://solana.com"} detail={t("balance")} at={full.balanceReadAt} now={now} />
              </>
            )}
          </p>
        )}
      </div>
    </header>
  );
}

function Explainer({ signedOut, illustrative }: { signedOut: boolean; illustrative: boolean }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-2 rounded-card border border-dashed border-border-subtle p-4">
      <p className="type-body-sm text-text-secondary">
        {t("An exit check asks Jupiter what it would pay in USDC for 10%, 25%, 50%, 75% and all of this position, and compares each quote with CoinGecko's price for the same tokens.")}
      </p>
      <p className="type-label text-text-muted">
        {signedOut
          ? t("Sign in to check a holding in your own wallet. The samples work without signing in.")
          : illustrative
            ? t("This is a sample: the quantity is illustrative, the market behind it is live.")
            : t("It reads your wallet's balance and asks for quotes only. Nothing is signed or sent.")}
      </p>
    </div>
  );
}

function LoadingResult() {
  const t = useT();
  return (
    <div className="flex flex-col gap-3" role="status">
      <span className="sr-only">{t("Checking…")}</span>
      <div className="grid grid-cols-1 gap-2 @[22rem]:grid-cols-2">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="h-[4.5rem] animate-pulse rounded-card border border-border-subtle bg-surface-raised" />
        ))}
      </div>
      <div className="h-44 animate-pulse rounded-card border border-border-subtle bg-surface-raised" />
      <div className="h-32 animate-pulse rounded-card border border-border-subtle bg-surface-raised" />
    </div>
  );
}

/** What stands in the way of reading the result: partial quotes, an old or missing price, nothing quoted. */
function Banners({ check, now, onRetry, retrying }: { check: ExitCheck; now: number | null; onRetry: () => void; retrying: boolean }) {
  const t = useT();
  const notes: { key: string; text: string; retry: boolean }[] = [];
  const failed = check.steps.filter((step) => step.status === "rate_limited" || step.status === "error").length;
  if (check.status === "unavailable") {
    notes.push({ key: "unavailable", text: t("Nothing could be quoted or priced this time. Jupiter or CoinGecko may be busy."), retry: true });
  } else if (failed > 0) {
    notes.push({
      key: "partial",
      text: failed === 1 ? t("One size couldn't be quoted. The rest stand on their own.") : t("{count} sizes couldn't be quoted. The rest stand on their own.", { count: failed }),
      retry: true,
    });
  }
  const reference = check.reference;
  if (reference.status === "stale" && reference.token !== null) {
    const minutes = now === null ? null : Math.round((now - Date.parse(reference.token.observedAt)) / 60_000);
    notes.push({
      key: "stale",
      text:
        minutes === null
          ? t("CoinGecko's price is older than {limit} minutes, so no size is judged against it.", { limit: REFERENCE_STALE_MS / 60_000 })
          : t("CoinGecko's price is {minutes} min old, older than {limit} minutes, so no size is judged against it.", { minutes, limit: REFERENCE_STALE_MS / 60_000 }),
      retry: false,
    });
  } else if (reference.status === "missing" || reference.status === "error") {
    notes.push({
      key: "missing",
      text: reference.status === "error" ? t("CoinGecko couldn't be read, so the quotes are shown without a shortfall.") : t("CoinGecko has no price for this token, so the quotes are shown without a shortfall."),
      retry: reference.status === "error",
    });
  }
  if (notes.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {notes.map((note) => (
        <div key={note.key} role="status" className="flex items-start gap-2 rounded-card border border-caution/40 bg-surface-raised p-3">
          <AlertTriangle size={14} strokeWidth={1.5} aria-hidden className="mt-0.5 shrink-0 text-caution" />
          <p className="type-label flex-1 text-text-secondary">{note.text}</p>
          {note.retry && (
            <Button size="xs" onClick={onRetry} disabled={retrying}>
              {t("Retry")}
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}

function Metric({ label, info, children, source }: { label: string; info?: string; children: React.ReactNode; source?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-card border border-border-subtle bg-surface-raised p-3">
      <span className="type-label flex items-center gap-1 text-text-muted">
        {label}
        {info !== undefined && <InfoTip text={info} />}
      </span>
      <div className="type-data min-w-0 text-text-primary">{children}</div>
      {source}
    </div>
  );
}

function money(value: string | null, masked: boolean): string {
  if (value === null) return "—";
  if (masked) return MASK;
  return formatUsd(toNumber(value) ?? 0);
}

function Summary({ check, now, masked }: { check: ExitCheck; now: number | null; masked: boolean }) {
  const t = useT();
  const step = headlineStep(check.steps);
  const full = step !== null && step.percents.includes(100);
  const unit = positionLabel(check.position);
  return (
    <section aria-label={t("Summary")} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h3 className="type-body-sm font-medium text-text-primary">{step === null || full ? t("Full exit") : t("At {share}", { share: sharesLabel(step.percents) })}</h3>
        <span className="type-label text-text-muted">{t("Tolerance {value} bps", { value: formatTolerance(check.tolerance.bps) })}</span>
      </div>
      {step !== null && !full && (
        <p className="type-label text-text-muted">{t("Jupiter couldn't quote the whole position, so these figures are for the largest size it did quote.")}</p>
      )}
      <div className="grid grid-cols-1 gap-2 @[22rem]:grid-cols-2">
        <Metric label={t("Reference value")} info={t("CoinGecko's price for these tokens, times the amount sold. The benchmark each quote is held to.")} source={check.reference.token !== null ? <PriceSourceLine read={check.reference.token} now={now} /> : undefined}>
          {step !== null && step.referenceUsd !== null ? money(step.referenceUsd, masked) : <span className="text-text-muted">{t("No CoinGecko price")}</span>}
        </Metric>
        <Metric
          label={t("Quoted proceeds")}
          info={t("What Jupiter's quote-only order says it would deliver in USDC, its fee already taken. An estimate: an order is built fresh when you swap.")}
          source={step !== null && step.quote !== null ? <SourceLine name="Jupiter" href={JUPITER_URL} detail={t("quote")} at={step.quote.quotedAt} now={now} /> : undefined}
        >
          {step !== null && step.quote !== null ? (
            <span className="flex flex-col">
              <span>{masked ? MASK : t("{value} USDC", { value: (toNumber(step.quote.outAmountDecimal) ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })}</span>
              {step.quotedUsd !== null && <span className="type-label text-text-muted">{t("≈ {value} at CoinGecko's USDC price", { value: money(step.quotedUsd, masked) })}</span>}
            </span>
          ) : (
            <span className="text-text-muted">{step === null ? t("No quote") : statusLine(step, t)}</span>
          )}
        </Metric>
        <Metric label={t("Estimated shortfall")} info={t("How far the quote falls below the reference, in basis points of the reference. Negative means the quote is above it.")}>
          <ShortfallFigure step={step} toleranceBps={check.tolerance.bps} masked={masked} />
        </Metric>
        <Metric label={t("Largest passing size")} info={t("The largest tested share of the position whose shortfall is at or under your tolerance of {value} bps.", { value: formatTolerance(check.tolerance.bps) })}>
          {check.passing !== null ? (
            <span className="flex flex-col">
              <span>{sharesLabel(check.passing.percents)}</span>
              <span className="type-label text-text-muted">
                {t("{amount} {unit} at {value} bps", { amount: masked ? MASK : formatTokenAmount(check.passing.amountDecimal, check.position.decimals), unit, value: formatBps(check.passing.shortfallBps) })}
              </span>
            </span>
          ) : (
            <span className="type-body-sm text-text-secondary">{gapText(check.passingGap, t)}</span>
          )}
        </Metric>
      </div>
    </section>
  );
}

function ShortfallFigure({ step, toleranceBps, masked }: { step: ExitStep | null; toleranceBps: string; masked: boolean }) {
  const t = useT();
  if (step === null || step.status !== "quoted") return <span className="text-text-muted">—</span>;
  if (step.shortfallBps === null) return <span className="type-body-sm text-text-muted">{t("No reference to compare with")}</span>;
  const above = isAboveReference(step);
  const difference = step.differenceUsd === null ? null : Math.abs(toNumber(step.differenceUsd) ?? 0);
  if (above) {
    return (
      <span className="flex flex-col">
        <span className="text-positive">{t("Quote above reference by {value} bps", { value: formatBps(step.shortfallBps) })}</span>
        <span className="type-label text-text-muted">
          {difference !== null && !masked ? t("{value} more than CoinGecko's value.", { value: formatUsd(difference) }) + " " : ""}
          {t("CoinGecko's price can lag the market; this is not a guaranteed gain.")}
        </span>
      </span>
    );
  }
  const within = step.withinTolerance === true;
  return (
    <span className="flex flex-col">
      <span className={cn(!within && "text-negative")}>{t("{value} bps", { value: formatBps(step.shortfallBps) })}</span>
      <span className="type-label text-text-muted">
        {within ? t("Within tolerance") : t("Over tolerance")}
        {difference !== null && !masked && <> · {t("{value} below CoinGecko's value", { value: formatUsd(difference) })}</>}
        <span className="sr-only"> {t("Tolerance {value} bps", { value: formatTolerance(toleranceBps) })}</span>
      </span>
    </span>
  );
}

function statusLine(step: ExitStep, t: ReturnType<typeof useT>): string {
  switch (step.status) {
    case "no_route":
      return t("No route at this size");
    case "below_minimum":
      return t("Below Jupiter's minimum");
    case "zero_size":
      return t("Too small to sell");
    case "rate_limited":
      return t("Jupiter is rate-limiting; try again");
    default:
      return t("Quote failed; try again");
  }
}

function gapText(gap: PassingGap | null, t: ReturnType<typeof useT>): string {
  switch (gap) {
    case "stale_reference":
      return t("Not judged: CoinGecko's price is too old.");
    case "no_reference":
      return t("Not judged: CoinGecko has no price.");
    case "none_quoted":
      return t("No size could be quoted.");
    case "none_within_tolerance":
      return t("No tested size is within tolerance, not even 10%.");
    default:
      return "—";
  }
}

/** Every source, with its link and time — and CoinGecko's attribution. */
function Sources({ check, now }: { check: ExitCheck; now: number | null }) {
  const t = useT();
  const firstQuote = check.steps.find((step) => step.quote !== null)?.quote ?? null;
  return (
    <footer className="flex flex-col gap-1.5 border-t border-border-subtle pt-3">
      <h3 className="type-label text-text-muted">{t("Sources")}</h3>
      <ul className="flex flex-col gap-1">
        <li className="type-label text-text-muted">
          {check.reference.token !== null ? (
            <PriceSourceLine read={check.reference.token} now={now} subject={positionLabel(check.position)} />
          ) : (
            <SourceLine name="CoinGecko" href={COINGECKO_API_URL} detail={t("no price")} at={check.reference.fetchedAt} now={now} subject={positionLabel(check.position)} />
          )}
        </li>
        {check.reference.usdc !== null && (
          <li className="type-label text-text-muted">
            <PriceSourceLine read={check.reference.usdc} now={now} subject={t("USDC")} />
          </li>
        )}
        <li>
          <SourceLine name="Jupiter" href={JUPITER_URL} detail={t("quote-only orders, no wallet named")} at={firstQuote?.quotedAt ?? null} now={now} />
        </li>
        {check.sources.balance !== null && check.position.balanceReadAt !== null && (
          <li>
            <SourceLine name={check.sources.balance.name} href={check.sources.balance.url} detail={t("wallet balance, in base units")} at={check.position.balanceReadAt} now={now} />
          </li>
        )}
      </ul>
      <p className="type-label text-text-muted">
        <a href={COINGECKO_API_URL} target="_blank" rel="noopener noreferrer" className="text-text-secondary underline underline-offset-2 hover:text-text-primary">
          {t("Price data by CoinGecko")}
        </a>
        {" · "}
        <a href={COINGECKO_ATTRIBUTION_URL} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-text-secondary hover:underline">
          {t("Attribution guide")}
        </a>
      </p>
      <p className="type-label text-text-muted">{t("An indicative estimate, not an order. A swap is quoted again, for your wallet, when you make it.")}</p>
    </footer>
  );
}
