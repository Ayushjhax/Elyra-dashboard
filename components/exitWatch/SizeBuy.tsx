"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, Play, RefreshCw, X } from "lucide-react";
import { Tip } from "@/components/shell/RouteDrawer";
import { Button } from "@/components/ui/Button";
import { CoinMark } from "@/components/ui/CoinMark";
import { useElyraAuth } from "@/components/providers/PrivyClientProvider";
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
import { parseTolerance, REFERENCE_STALE_MS } from "@/lib/exitWatch/engine";
import {
  bpsAsPercent,
  buyBody,
  buyMode,
  formatBps,
  formatTokenAmount,
  formatTolerance,
  formatUsdcAmount,
  groupDigits,
  lamportsAsSol,
  OTHER_TOKEN,
  positionLabel,
  quotedKey,
  shortMint,
  toNumber,
  type BuyDraft,
} from "@/lib/exitWatch/present";
import { gapWithin, parseBuyInput, BUY_INPUT_LIMIT, type BuyInputProblem } from "@/lib/exitWatch/roundTrip";
import { BUY_SAMPLE_INPUTS, EXIT_SAMPLES } from "@/lib/exitWatch/samples";
import type { LegStatus, RoundTripEstimate, RoundTripLeg, RoundTripRow } from "@/lib/exitWatch/types";
import type { RunState } from "@/lib/exitWatch/useExitWatch";
import { useTickerLogos } from "@/lib/market/tickerLogos";
import { isSolanaAddress } from "@/lib/solana/address";
import { formatUsd } from "@/lib/format";
import { useT } from "@/lib/i18n/client";
import { msg } from "@/lib/i18n/translate";
import { useSecond } from "@/lib/useClock";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   Size a buy: what a round trip would cost at a few USDC sizes.

   For each size, two indicative quotes from Jupiter's quote-only order —
   USDC into the token, then the token back into USDC for exactly the base
   units the first returned (lib/exitWatch/sizeBuy.ts). The gap is USDC in
   against USDC out, so it needs no price; CoinGecko's prices, when they
   answer, only say which leg the gap sits in.

   The sizes are compared side by side against a tolerance the person sets.
   Changing the tolerance re-judges the same quotes on the page, exactly as
   the server would (`gapWithin`); changing the token or the sizes needs a
   new run, and the page says so. Each size has a trace back to its two
   quote legs, in base units. Read-only: nothing is signed, built or stored.

   The form and the result live in ExitWatchView, so opening a check and
   coming back keeps both.
--------------------------------------------------------------------------- */

interface TokenGroup {
  label: string;
  symbols: string[];
}

const MODES = [
  ["token", msg("Any token")],
  ["sample", msg("Samples")],
] as const;

const FIELD = "type-data h-[var(--control-h)] w-full min-w-0 rounded-control border bg-surface-base px-2.5 text-right text-text-primary tabular-nums outline-none focus-visible:border-accent";

export function SizeBuy({
  draft,
  onDraft,
  state,
  onRun,
  ran,
}: {
  draft: BuyDraft;
  onDraft: (next: BuyDraft) => void;
  state: RunState<RoundTripEstimate>;
  /** Sends the body; the caller records what it asked to quote. */
  onRun: (body: object, quoted: string) => void;
  /** What the shown result quoted (`quotedKey`), to tell when the form has moved on. */
  ran: string | null;
}) {
  const t = useT();
  const auth = useElyraAuth();
  const now = useSecond();
  const mode = buyMode(draft, auth.authenticated);
  const toleranceValid = parseTolerance(draft.tolerance) !== null;
  const built = buyBody({ ...draft, mode });
  const signedOut = mode === "token" && auth.ready && !auth.authenticated;
  const running = state.status === "running";
  const estimate = state.data;
  const current = "body" in built ? quotedKey(built.body) : null;
  const formMoved = estimate !== null && ran !== null && current !== null && current !== ran;
  /* Verdicts follow the field as it is typed; an unreadable field leaves them at the run's own tolerance. */
  const judgeAt = toleranceValid ? draft.tolerance.trim() : (estimate?.tolerance.bps ?? null);

  const set = (patch: Partial<BuyDraft>) => onDraft({ ...draft, ...patch });

  const start = () => {
    if (running || !toleranceValid || !("body" in built)) return;
    if (mode === "token" && !auth.authenticated) {
      auth.login();
      return;
    }
    onRun(built.body, quotedKey(built.body));
  };

  return (
    <div className="@container flex min-w-0 flex-col gap-4" aria-busy={running}>
      <p className="type-body-sm text-text-secondary">
        {t("What would a round trip cost? For each size, Jupiter quotes USDC into the token, then the token back into USDC for exactly what the first quote returned.")}
      </p>

      <div className="flex flex-col gap-3 rounded-card border border-border-subtle bg-surface-raised p-3">
        <div role="radiogroup" aria-label={t("What to size")} className="grid grid-cols-2 gap-1 rounded-control border border-border-subtle bg-surface-base p-1">
          {MODES.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={mode === id}
              onClick={() => set({ mode: id })}
              disabled={running}
              className={cn(
                "type-label flex min-h-9 items-center justify-center rounded-chip px-2",
                "transition-colors duration-[var(--dur-fast)] ease-brand",
                mode === id ? "bg-surface-active font-semibold text-text-primary" : "text-text-muted hover:bg-surface-hover hover:text-text-primary",
              )}
            >
              {t(label)}
            </button>
          ))}
        </div>

        {mode === "sample" ? (
          <SamplePicker value={draft.sampleId} onChange={(sampleId) => set({ sampleId })} disabled={running} />
        ) : (
          <TokenForm draft={draft} set={set} disabled={running} signedOut={signedOut} />
        )}

        <ToleranceField
          id="buy-tolerance"
          value={draft.tolerance}
          onChange={(tolerance) => set({ tolerance })}
          valid={toleranceValid}
          disabled={false}
          info={t("The most a round trip may cost, in basis points of the USDC put in. 100 bps is 1%.")}
          note={estimate !== null ? t("Changing it re-judges these quotes; it doesn't ask Jupiter again.") : undefined}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="accent" onClick={start} disabled={running || !toleranceValid || !("body" in built) || (mode === "token" && !auth.ready)}>
            {running ? <RefreshCw size={14} strokeWidth={1.5} aria-hidden className="animate-spin" /> : <Play size={14} strokeWidth={1.5} aria-hidden />}
            {running ? t("Quoting…") : signedOut ? t("Sign in to size") : estimate === null || formMoved ? t("Size this buy") : t("Run again")}
          </Button>
          <span className="type-label text-text-muted" aria-live="polite">
            {running
              ? t("Asking Jupiter for two quotes at each size")
              : formMoved
                ? <span className="text-caution">{t("The form has changed since these quotes. Run it to quote what's typed.")}</span>
                : estimate !== null && now !== null
                  ? <CheckedAt at={estimate.checkedAt} now={now} />
                  : t("Two indicative quotes per size, nothing to sign")}
          </span>
        </div>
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

      {estimate === null && running && <LoadingResult />}
      {estimate === null && !running && state.status !== "failed" && <Explainer />}

      {estimate !== null && judgeAt !== null && (
        <div className={cn("flex flex-col gap-4 transition-opacity", (running || formMoved) && "opacity-60")}>
          <ResultHeader estimate={estimate} />
          <Banners estimate={estimate} now={now} onRetry={start} retrying={running} />
          <Comparison estimate={estimate} toleranceBps={judgeAt} />
          <Traces estimate={estimate} now={now} />
          <FeeNote estimate={estimate} />
          <Sources estimate={estimate} now={now} />
        </div>
      )}
    </div>
  );
}

/* ── The form ────────────────────────────────────────────────────────── */

function SamplePicker({ value, onChange, disabled }: { value: string; onChange: (id: string) => void; disabled: boolean }) {
  const t = useT();
  const logos = useTickerLogos(EXIT_SAMPLES.map((sample) => sample.symbol));
  return (
    <div className="flex flex-col gap-2">
      <div role="radiogroup" aria-label={t("Sample token")} className="flex flex-wrap gap-1.5">
        {EXIT_SAMPLES.map((sample) => (
          <button
            key={sample.id}
            type="button"
            role="radio"
            aria-checked={value === sample.id}
            onClick={() => onChange(sample.id)}
            disabled={disabled}
            className={cn(
              "flex min-h-10 items-center gap-2 rounded-control border px-2.5",
              "transition-colors duration-[var(--dur-fast)] ease-brand",
              value === sample.id ? "border-accent-quiet bg-surface-active text-text-primary" : "border-border-subtle text-text-secondary hover:bg-surface-hover hover:text-text-primary",
            )}
          >
            <CoinMark symbol={sample.symbol} logo={logos(sample.symbol).logo} fallbackLogo={logos(sample.symbol).fallbackLogo} size={20} />
            <span className="type-body-sm font-medium">{sample.symbol}</span>
          </button>
        ))}
      </div>
      <p className="type-label flex flex-wrap items-center gap-1.5 text-text-muted">
        <span className="type-data-sm text-text-secondary">{t("{sizes} USDC", { sizes: BUY_SAMPLE_INPUTS.map((size) => formatTokenAmount(size, 6)).join(" · ") })}</span>
        <Tip openOnTap label={t("Fixed sizes, so the demo can't be used to quote any token at any size. The quotes behind them are live.")}>
          <span tabIndex={0} className="type-label rounded-chip border border-accent-quiet px-1.5 text-text-primary">
            {t("Sample sizes")}
          </span>
        </Tip>
      </p>
    </div>
  );
}

function inputProblemText(problem: BuyInputProblem, t: ReturnType<typeof useT>): string {
  switch (problem) {
    case "too_small":
      return t("At least 1 USDC.");
    case "too_large":
      return t("At most 1,000,000 USDC.");
    case "too_precise":
      return t("USDC has six decimal places.");
    default:
      return t("Type a number, such as 2500.");
  }
}

function TokenForm({ draft, set, disabled, signedOut }: { draft: BuyDraft; set: (patch: Partial<BuyDraft>) => void; disabled: boolean; signedOut: boolean }) {
  const t = useT();
  const [groups, setGroups] = useState<TokenGroup[]>([]);
  useEffect(() => {
    let cancelled = false;
    /* The swap allowlist is served, never copied into the client (lib/trade.ts is server-only). */
    void fetch("/api/swap/tokens")
      .then((response) => response.json() as Promise<{ groups?: TokenGroup[] }>)
      .then((payload) => {
        if (!cancelled) setGroups(payload.groups ?? []);
      })
      .catch(() => {
        /* The picker keeps SOL and "paste a mint"; only the list is lost. */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* USDC is what a buy is paid in, so it is never the token bought. */
  const listed = useMemo(
    () => groups.map((group) => ({ ...group, symbols: group.symbols.filter((symbol) => symbol.toUpperCase() !== "USDC") })).filter((group) => group.symbols.length > 0),
    [groups],
  );
  const known = new Set(listed.flatMap((group) => group.symbols));
  const problems = draft.inputs.flatMap((value, index) => {
    const typed = value.trim();
    if (typed === "") return [];
    const parsed = parseBuyInput(typed);
    return "problem" in parsed ? [{ index, text: inputProblemText(parsed.problem, t) }] : [];
  });
  const empty = draft.inputs.every((value) => value.trim() === "");
  const mintTyped = draft.mint.trim();
  const mintBad = draft.token === OTHER_TOKEN && mintTyped !== "" && !isSolanaAddress(mintTyped);

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        <span className="type-label text-text-muted">{t("Token to buy")}</span>
        <select
          value={draft.token}
          onChange={(event) => set({ token: event.target.value })}
          disabled={disabled}
          className="type-data-sm h-[var(--control-h)] rounded-control border border-border-strong bg-surface-base px-2 text-text-primary outline-none focus-visible:border-accent"
        >
          {!known.has("SOL") && <option value="SOL">SOL</option>}
          {draft.token !== OTHER_TOKEN && draft.token !== "SOL" && !known.has(draft.token) && <option value={draft.token}>{draft.token}</option>}
          {listed.map((group) => (
            <optgroup key={group.label} label={t(group.label)}>
              {group.symbols.map((symbol) => (
                <option key={symbol} value={symbol}>
                  {symbol}
                </option>
              ))}
            </optgroup>
          ))}
          <option value={OTHER_TOKEN}>{t("Other: paste a mint")}</option>
        </select>
      </label>
      {draft.token === OTHER_TOKEN && (
        <label className="flex flex-col gap-1">
          <span className="type-label text-text-muted">{t("Token mint")}</span>
          <input
            value={draft.mint}
            onChange={(event) => set({ mint: event.target.value })}
            disabled={disabled}
            spellCheck={false}
            autoComplete="off"
            placeholder={t("Solana mint address")}
            aria-invalid={mintBad}
            className={cn(
              "type-mono-addr h-10 w-full rounded-control border bg-surface-base px-3 text-text-primary outline-none placeholder:text-text-muted focus-visible:border-accent",
              mintBad ? "border-negative" : "border-border-strong",
            )}
          />
          <span className={cn("type-label", mintBad ? "text-negative" : "text-text-muted")}>
            {mintBad ? t("That isn't a Solana token address.") : t("Any Solana mint. One off Elyra's and Jupiter's verified lists is named by its address.")}
          </span>
        </label>
      )}

      <fieldset className="flex min-w-0 flex-col gap-1">
        <legend className="type-label mb-1 text-text-muted">{t("Sizes in USDC, up to {count}", { count: BUY_INPUT_LIMIT })}</legend>
        <div className="grid grid-cols-3 gap-1.5">
          {draft.inputs.map((value, index) => {
            const bad = problems.some((problem) => problem.index === index);
            return (
              <label key={index} className="min-w-0">
                <span className="sr-only">{t("Size {number} in USDC", { number: index + 1 })}</span>
                <input
                  inputMode="decimal"
                  value={value}
                  disabled={disabled}
                  placeholder={index === 0 ? undefined : t("Optional")}
                  onChange={(event) => {
                    const inputs: BuyDraft["inputs"] = [...draft.inputs];
                    inputs[index] = event.target.value;
                    set({ inputs });
                  }}
                  aria-invalid={bad}
                  className={cn(FIELD, "placeholder:text-left placeholder:text-text-muted", bad ? "border-negative" : "border-border-strong")}
                />
              </label>
            );
          })}
        </div>
        {problems.map((problem) => (
          <p key={problem.index} className="type-label text-negative">
            {t("Size {number}: {problem}", { number: problem.index + 1, problem: problem.text })}
          </p>
        ))}
        {empty && <p className="type-label text-negative">{t("Type at least one size.")}</p>}
      </fieldset>

      {signedOut && <p className="type-label text-text-muted">{t("Sign in to size a buy of any token. The samples work without signing in.")}</p>}
    </div>
  );
}

function Explainer() {
  const t = useT();
  return (
    <div className="flex flex-col gap-2 rounded-card border border-dashed border-border-subtle p-4">
      <p className="type-body-sm text-text-secondary">
        {t("The gap between the USDC that goes in and the USDC that comes back is what buying and leaving again would cost now: both sides of the market, at one moment.")}
      </p>
      <p className="type-label text-text-muted">{t("Two indicative quotes per size, at current market conditions. Nothing is signed, sent or stored.")}</p>
    </div>
  );
}

function LoadingResult() {
  const t = useT();
  return (
    <div className="flex flex-col gap-3" role="status">
      <span className="sr-only">{t("Quoting…")}</span>
      <div className="h-12 animate-pulse rounded-card border border-border-subtle bg-surface-raised" />
      <div className="h-48 animate-pulse rounded-card border border-border-subtle bg-surface-raised" />
      <div className="h-24 animate-pulse rounded-card border border-border-subtle bg-surface-raised" />
    </div>
  );
}

/* ── The result ──────────────────────────────────────────────────────── */

/** A size as the person typed it: "1,000", or "2,500.5" — never padded with cents. */
function inputSize(amountDecimal: string): string {
  return formatTokenAmount(amountDecimal, 6);
}

function tokenUnit(estimate: RoundTripEstimate): string {
  return positionLabel(estimate.token);
}

function ResultHeader({ estimate }: { estimate: RoundTripEstimate }) {
  const t = useT();
  const { token } = estimate;
  const logos = useTickerLogos(token.verified && token.symbol !== null ? [token.symbol] : []);
  const logo = token.verified && token.symbol !== null ? logos(token.symbol) : undefined;
  return (
    <header className="flex min-w-0 items-start gap-3">
      <PositionMark position={token} logo={logo} size={32} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="type-h3 min-w-0 truncate text-text-primary">{t("Buying {unit} with USDC", { unit: tokenUnit(estimate) })}</h2>
          {token.illustrative && (
            <Tip openOnTap label={t("Fixed sizes, so the demo can't be used to quote any token at any size. The quotes behind them are live.")}>
              <span tabIndex={0} className="type-label rounded-chip border border-accent-quiet px-1.5 text-text-primary">
                {t("Sample sizes")}
              </span>
            </Tip>
          )}
        </div>
        <PositionName position={token} className="type-body-sm text-text-secondary" />
        <p className="type-label text-text-muted">{t("Two indicative quotes per size, at current market conditions.")}</p>
      </div>
    </header>
  );
}

function failedLegs(row: RoundTripRow): RoundTripLeg[] {
  return [row.buy, row.sell].filter((leg) => leg.status === "rate_limited" || leg.status === "error");
}

function Banners({ estimate, now, onRetry, retrying }: { estimate: RoundTripEstimate; now: number | null; onRetry: () => void; retrying: boolean }) {
  const t = useT();
  const notes: { key: string; text: string; retry: boolean }[] = [];
  const incomplete = estimate.rows.filter((row) => row.status !== "complete").length;
  const retryable = estimate.rows.some((row) => failedLegs(row).length > 0);
  if (estimate.status === "unavailable") {
    notes.push({ key: "unavailable", text: t("Nothing could be quoted this time. Jupiter may be busy."), retry: true });
  } else if (incomplete > 0) {
    notes.push({
      key: "partial",
      text:
        incomplete === 1
          ? t("One size couldn't be quoted both ways. The others stand on their own.")
          : t("{count} sizes couldn't be quoted both ways. The others stand on their own.", { count: incomplete }),
      retry: retryable,
    });
  }
  const reference = estimate.reference;
  if (reference.status === "stale" && reference.token !== null) {
    const minutes = now === null ? null : Math.round((now - Date.parse(reference.token.observedAt)) / 60_000);
    notes.push({
      key: "stale",
      text:
        minutes === null
          ? t("CoinGecko's price is older than {limit} minutes, so the split between the legs uses an old price. The gap itself needs no price.", { limit: REFERENCE_STALE_MS / 60_000 })
          : t("CoinGecko's price is {minutes} min old, so the split between the legs uses an old price. The gap itself needs no price.", { minutes }),
      retry: false,
    });
  } else if (reference.status === "missing" || reference.status === "error") {
    notes.push({
      key: "missing",
      text:
        reference.status === "error"
          ? t("CoinGecko couldn't be read, so the gap isn't split between the legs. The gap itself needs no price.")
          : t("CoinGecko has no price for this token, so the gap isn't split between the legs. The gap itself needs no price."),
      retry: false,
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

function legStatusText(status: LegStatus, t: ReturnType<typeof useT>): string {
  switch (status) {
    case "no_route":
      return t("No route");
    case "below_minimum":
      return t("Below Jupiter's minimum");
    case "rate_limited":
      return t("Rate-limited");
    case "not_asked":
      return t("Not asked");
    case "quoted":
      return t("Quoted");
    default:
      return t("Failed");
  }
}

/** A row's gap is a cost when positive; a negative gap means selling back returned more than the buy cost. */
function isReturn(row: RoundTripRow): boolean {
  return row.gap !== null && row.gap.amount.startsWith("-");
}

/** Tokens in the comparison: whole tokens from 100,000 up, so three sizes sit side by side. The trace keeps every unit. */
function comparedTokens(amountDecimal: string, decimals: number): string {
  const value = Number(amountDecimal);
  if (Number.isFinite(value) && Math.abs(value) >= 100_000) return Math.round(value).toLocaleString("en-US");
  return formatTokenAmount(amountDecimal, decimals);
}

function Comparison({ estimate, toleranceBps }: { estimate: RoundTripEstimate; toleranceBps: string }) {
  const t = useT();
  const unit = tokenUnit(estimate);
  const verdicts = estimate.rows.map((row) => gapWithin(row.gap?.amount ?? null, row.input.amount, toleranceBps));
  const anyReturn = estimate.rows.some(isReturn);
  const cell = "px-1.5 py-2 text-right align-top tabular-nums";
  const rowHead = "type-label whitespace-normal py-2 pr-1.5 text-left align-top font-normal text-text-muted";
  const gapTone = (row: RoundTripRow, index: number) => (isReturn(row) ? "text-positive" : verdicts[index] === false ? "text-negative" : undefined);

  /* One figure of one size, the same in the table and the cards. */
  const tokens = (row: RoundTripRow) =>
    row.tokens !== null ? comparedTokens(row.tokens.amountDecimal, estimate.token.decimals) : <span className="type-label text-text-muted">{legStatusText(row.buy.status, t)}</span>;
  const proceeds = (row: RoundTripRow) =>
    row.proceeds !== null ? (
      formatUsdcAmount(row.proceeds.amountDecimal)
    ) : row.status === "sell_failed" ? (
      <span className="type-label text-text-muted">{legStatusText(row.sell.status, t)}</span>
    ) : (
      <span className="text-text-muted">—</span>
    );
  const gapUsdc = (row: RoundTripRow) => (row.gap !== null ? formatUsdcAmount(row.gap.amountDecimal) : <span className="text-text-muted">—</span>);
  const gapPct = (row: RoundTripRow) =>
    row.gap !== null ? (
      <Tip openOnTap label={t("{value} bps of the USDC put in", { value: `${isReturn(row) ? "−" : ""}${formatBps(row.gap.bps)}` })}>
        <span tabIndex={0}>{`${isReturn(row) ? "−" : ""}${bpsAsPercent(row.gap.bps)}%`}</span>
      </Tip>
    ) : (
      <span className="text-text-muted">—</span>
    );

  return (
    <section className="flex flex-col gap-2" aria-labelledby="buy-compare">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h3 id="buy-compare" className="type-body-sm font-medium text-text-primary">
          {t("Round trip by size")}
        </h3>
        <span className="type-label text-text-muted">{t("Tolerance {value} bps", { value: formatTolerance(toleranceBps) })}</span>
      </div>

      {/* A phone, or a narrow column: one card per size. */}
      <ul className="flex flex-col gap-1.5 @[22rem]:hidden">
        {estimate.rows.map((row, index) => (
          <li key={row.input.amount} className="flex flex-col gap-1.5 rounded-card border border-border-subtle bg-surface-raised p-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="type-data-sm font-medium text-text-primary">{t("{amount} USDC in", { amount: inputSize(row.input.amountDecimal) })}</span>
              <span className="type-label">
                <Verdict within={verdicts[index] ?? null} />
              </span>
            </div>
            <dl className="type-data-sm grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1">
              <dt className="type-label text-text-muted">{t("Expected {unit}", { unit })}</dt>
              <dd className="text-right tabular-nums text-text-primary">{tokens(row)}</dd>
              <dt className="type-label text-text-muted">{t("Exit proceeds (USDC)")}</dt>
              <dd className="text-right tabular-nums text-text-primary">{proceeds(row)}</dd>
              <dt className="type-label text-text-muted">{t("Round-trip gap (USDC)")}</dt>
              <dd className={cn("text-right tabular-nums text-text-primary", gapTone(row, index))}>{gapUsdc(row)}</dd>
              <dt className="type-label text-text-muted">{t("Round-trip gap (%)")}</dt>
              <dd className={cn("text-right tabular-nums text-text-primary", gapTone(row, index))}>{gapPct(row)}</dd>
            </dl>
          </li>
        ))}
      </ul>

      {/* Wide enough: the sizes side by side, one figure per row. */}
      <div className="hidden overflow-x-auto rounded-card border border-border-subtle bg-surface-raised px-2 @[22rem]:block">
        <table className="type-data-sm w-full border-collapse whitespace-nowrap">
          <caption className="sr-only">{t("Round trip by size, judged at a tolerance of {value} bps", { value: formatTolerance(toleranceBps) })}</caption>
          <thead>
            <tr className="border-b border-border-subtle">
              <th scope="col" className={rowHead}>
                <span className="sr-only">{t("Figure")}</span>
              </th>
              {estimate.rows.map((row) => (
                <th key={row.input.amount} scope="col" className={cn(cell, "font-medium text-text-primary")}>
                  <span className="block">{inputSize(row.input.amountDecimal)}</span>
                  <span className="type-label block font-normal text-text-muted">{t("USDC in")}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="text-text-primary">
            <tr className="border-b border-border-subtle">
              <th scope="row" className={rowHead}>
                {t("Expected {unit}", { unit })}
              </th>
              {estimate.rows.map((row) => (
                <td key={row.input.amount} className={cell}>
                  {tokens(row)}
                </td>
              ))}
            </tr>
            <tr className="border-b border-border-subtle">
              <th scope="row" className={rowHead}>
                {t("Exit proceeds (USDC)")}
              </th>
              {estimate.rows.map((row) => (
                <td key={row.input.amount} className={cell}>
                  {proceeds(row)}
                </td>
              ))}
            </tr>
            <tr className="border-b border-border-subtle">
              <th scope="row" className={rowHead}>
                {t("Round-trip gap (USDC)")}
              </th>
              {estimate.rows.map((row, index) => (
                <td key={row.input.amount} className={cn(cell, gapTone(row, index))}>
                  {gapUsdc(row)}
                </td>
              ))}
            </tr>
            <tr className="border-b border-border-subtle">
              <th scope="row" className={rowHead}>
                {t("Round-trip gap (%)")}
              </th>
              {estimate.rows.map((row, index) => (
                <td key={row.input.amount} className={cn(cell, gapTone(row, index))}>
                  {gapPct(row)}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row" className={rowHead}>
                {t("Against tolerance")}
              </th>
              {estimate.rows.map((row, index) => (
                <td key={row.input.amount} className={cell}>
                  <Verdict within={verdicts[index] ?? null} />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      {anyReturn && (
        <p className="type-label text-text-muted">
          {t("A negative gap means selling back returned more than the buy cost. Two quotes a moment apart can cross; it is not a guaranteed gain.")}
        </p>
      )}
    </section>
  );
}

function Verdict({ within }: { within: boolean | null }) {
  const t = useT();
  if (within === null) return <span className="text-text-muted">—</span>;
  return within ? (
    <span className="inline-flex items-center justify-end gap-1 text-text-primary">
      <Check size={13} strokeWidth={1.75} aria-hidden />
      {t("Within")}
    </span>
  ) : (
    <span className="inline-flex items-center justify-end gap-1 text-negative">
      <X size={13} strokeWidth={1.75} aria-hidden />
      {t("Over")}
    </span>
  );
}

/* ── The trace: every figure back to its two quotes ─────────────────── */

function Traces({ estimate, now }: { estimate: RoundTripEstimate; now: number | null }) {
  const t = useT();
  return (
    <section className="flex flex-col gap-2" aria-labelledby="buy-trace">
      <h3 id="buy-trace" className="type-label text-text-muted">
        {t("Trace each size to its two quotes")}
      </h3>
      <ul className="flex flex-col gap-1.5">
        {estimate.rows.map((row) => (
          <li key={row.input.amount}>
            <details className="group rounded-card border border-border-subtle bg-surface-raised">
              <summary className="type-body-sm flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-text-primary">
                <span>{t("{amount} USDC", { amount: inputSize(row.input.amountDecimal) })}</span>
                <span className="type-label text-text-muted group-open:hidden">{t("Show both legs")}</span>
                <span className="type-label hidden text-text-muted group-open:inline">{t("Hide")}</span>
              </summary>
              <div className="flex flex-col gap-3 border-t border-border-subtle px-3 py-3">
                <Leg leg={row.buy} number={1} estimate={estimate} now={now} />
                <Leg leg={row.sell} number={2} estimate={estimate} now={now} chainedFrom={row.buy.quote?.outAmount ?? null} />
                <GapLine row={row} />
                {row.split !== null && <Split row={row} estimate={estimate} now={now} />}
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Leg({
  leg,
  number,
  estimate,
  now,
  chainedFrom,
}: {
  leg: RoundTripLeg;
  number: 1 | 2;
  estimate: RoundTripEstimate;
  now: number | null;
  /** For the sale: the purchase's exact output, which it must have asked to sell. */
  chainedFrom?: string | null;
}) {
  const t = useT();
  const unit = tokenUnit(estimate);
  const buying = leg.side === "buy";
  const inUnit = buying ? "USDC" : unit;
  const outUnit = buying ? unit : "USDC";
  const chained = chainedFrom !== undefined && chainedFrom !== null && leg.inAmount === chainedFrom;
  const quote = leg.quote;
  const fees = quote?.networkFees ?? null;
  const feeSol = fees === null ? null : lamportsAsSol(fees.totalLamports);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h4 className="type-label font-medium text-text-primary">
          {buying ? t("Leg {number} · Buy, {from} → {to}", { number, from: inUnit, to: outUnit }) : t("Leg {number} · Sell back, {from} → {to}", { number, from: inUnit, to: outUnit })}
        </h4>
        <span className={cn("type-label", leg.status === "quoted" ? "text-text-muted" : "text-caution")}>{legStatusText(leg.status, t)}</span>
      </div>
      {leg.inAmount === null ? (
        <p className="type-label text-text-muted">{t("Not asked: the buy returned nothing to sell.")}</p>
      ) : (
        <dl className="type-label grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
          <dt className="text-text-muted">{t("Sent")}</dt>
          <dd className="flex min-w-0 flex-col text-text-primary">
            <span className="type-data-sm">{t("{amount} {unit}", { amount: groupDigits(leg.inAmountDecimal ?? ""), unit: inUnit })}</span>
            <span className="type-mono-addr break-all text-text-muted">{t("{amount} base units", { amount: leg.inAmount })}</span>
            {chained && (
              <span className="inline-flex items-center gap-1 text-text-secondary">
                <Check size={12} strokeWidth={1.75} aria-hidden />
                {t("Exactly what leg 1 returned")}
              </span>
            )}
          </dd>
          {quote !== null ? (
            <>
              <dt className="text-text-muted">{t("Quoted")}</dt>
              <dd className="flex min-w-0 flex-col text-text-primary">
                <span className="type-data-sm">{t("{amount} {unit}", { amount: groupDigits(quote.outAmountDecimal), unit: outUnit })}</span>
                <span className="type-mono-addr break-all text-text-muted">{t("{amount} base units", { amount: quote.outAmount })}</span>
              </dd>
              <dt className="text-text-muted">{t("Route")}</dt>
              <dd className="min-w-0 text-text-secondary">
                {quote.routeLabels.length > 0 ? quote.routeLabels.join(", ") : t("Not named")}
                {quote.router !== null && <> · {t("router {name}", { name: quote.router })}</>}
              </dd>
              <dt className="text-text-muted">{t("Jupiter fee")}</dt>
              <dd className="text-text-secondary">{quote.feeBps !== null ? t("{value} bps, already in the quote", { value: quote.feeBps }) : t("Not stated")}</dd>
              <dt className="text-text-muted">{t("Price impact")}</dt>
              <dd className="text-text-secondary">{quote.priceImpactPct !== null ? t("{value}%, Jupiter's estimate", { value: (toNumber(quote.priceImpactPct) ?? 0).toLocaleString("en-US", { maximumFractionDigits: 4 }) }) : t("Not stated")}</dd>
              <dt className="text-text-muted">{t("Network fees")}</dt>
              <dd className="text-text-secondary">
                {fees !== null && feeSol !== null
                  ? fees.payer !== null
                    ? t("{amount} SOL, paid by {payer}; not in the gap", { amount: feeSol, payer: shortMint(fees.payer) })
                    : t("{amount} SOL, not in the gap", { amount: feeSol })
                  : t("Not stated for a quote with no wallet")}
              </dd>
            </>
          ) : (
            leg.error !== null && (
              <>
                <dt className="text-text-muted">{t("Answer")}</dt>
                <dd className="text-text-secondary">{legStatusText(leg.status, t)}</dd>
              </>
            )
          )}
        </dl>
      )}
      {quote !== null && (
        <SourceLine name="Jupiter" href={JUPITER_URL} detail={quote.requestId !== null ? t("quote {id}", { id: shortMint(quote.requestId) }) : t("quote")} at={quote.quotedAt} now={now} />
      )}
    </div>
  );
}

function GapLine({ row }: { row: RoundTripRow }) {
  const t = useT();
  if (row.gap === null || row.proceeds === null) {
    return <p className="type-label text-text-muted">{t("No gap: this size wasn't quoted both ways. The other sizes are unaffected.")}</p>;
  }
  const back = isReturn(row);
  return (
    <div className="flex flex-col gap-0.5 border-t border-border-subtle pt-2">
      <p className="type-data-sm text-text-primary">
        {t("{input} USDC in − {proceeds} USDC back = {gap} USDC", { input: groupDigits(row.input.amountDecimal), proceeds: groupDigits(row.proceeds.amountDecimal), gap: groupDigits(row.gap.amountDecimal) })}
      </p>
      <p className={cn("type-label", back ? "text-positive" : "text-text-muted")}>
        {back
          ? t("Selling back returned {value} bps more than the buy cost.", { value: formatBps(row.gap.bps) })
          : t("{bps} bps, {pct}% of the USDC put in.", { bps: formatBps(row.gap.bps), pct: bpsAsPercent(row.gap.bps) })}
      </p>
    </div>
  );
}

function signedUsd(text: string): string {
  const value = toNumber(text) ?? 0;
  return `${value < 0 ? "−" : ""}${formatUsd(Math.abs(value))}`;
}

function signedBps(text: string): string {
  return `${Number(text) < 0 ? "−" : ""}${formatBps(text)}`;
}

/** Where the gap sits, against CoinGecko's prices: what each leg gave up. The two add up to the gap in dollars. */
function Split({ row, estimate, now }: { row: RoundTripRow; estimate: RoundTripEstimate; now: number | null }) {
  const t = useT();
  const split = row.split;
  if (split === null) return null;
  return (
    <div className="flex flex-col gap-1">
      <p className="type-label text-text-muted">{t("Against CoinGecko's prices, each leg gave up (negative: it beat the price):")}</p>
      <dl className="type-label grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5">
        <dt className="text-text-muted">{t("Buy leg")}</dt>
        <dd className="type-data-sm text-text-secondary">{t("{usd} · {bps} bps", { usd: signedUsd(split.buyUsd), bps: signedBps(split.buyBps) })}</dd>
        <dt className="text-text-muted">{t("Sell leg")}</dt>
        <dd className="type-data-sm text-text-secondary">{t("{usd} · {bps} bps", { usd: signedUsd(split.sellUsd), bps: signedBps(split.sellBps) })}</dd>
      </dl>
      {estimate.reference.token !== null && <PriceSourceLine read={estimate.reference.token} now={now} subject={tokenUnit(estimate)} />}
    </div>
  );
}

function FeeNote({ estimate }: { estimate: RoundTripEstimate }) {
  const t = useT();
  const stated = estimate.rows.some((row) => (row.buy.quote?.networkFees ?? null) !== null || (row.sell.quote?.networkFees ?? null) !== null);
  return (
    <p className="type-label rounded-card border border-border-subtle p-3 text-text-secondary">
      {stated
        ? t("Solana network fees are not in the gap. Where Jupiter stated them for a quote, they are listed under that leg.")
        : t("Solana network fees are not included. Jupiter states them only for an order built for a wallet, and these quotes name none. Jupiter's own fee is already inside each quote.")}
    </p>
  );
}

function Sources({ estimate, now }: { estimate: RoundTripEstimate; now: number | null }) {
  const t = useT();
  const firstQuote =
    estimate.rows
      .flatMap((row) => [row.buy.quote, row.sell.quote])
      .filter((quote) => quote !== null)
      .map((quote) => quote.quotedAt)
      .sort()[0] ?? null;
  const unit = tokenUnit(estimate);
  return (
    <footer className="flex flex-col gap-1.5 border-t border-border-subtle pt-3">
      <h3 className="type-label text-text-muted">{t("Sources")}</h3>
      <ul className="flex flex-col gap-1">
        <li>
          <SourceLine name="Jupiter" href={JUPITER_URL} detail={t("two quote-only orders per size, no wallet named")} at={firstQuote} now={now} />
        </li>
        <li className="type-label text-text-muted">
          {estimate.reference.token !== null ? (
            <PriceSourceLine read={estimate.reference.token} now={now} subject={unit} />
          ) : (
            <SourceLine name="CoinGecko" href={COINGECKO_API_URL} detail={t("no price")} at={estimate.reference.fetchedAt} now={now} subject={unit} />
          )}
        </li>
        {estimate.reference.usdc !== null && (
          <li className="type-label text-text-muted">
            <PriceSourceLine read={estimate.reference.usdc} now={now} subject={t("USDC")} />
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
      <p className="type-label text-text-muted">{t("Two indicative quotes at current market conditions, not an order. A swap is quoted again, for your wallet, when you make it.")}</p>
    </footer>
  );
}
