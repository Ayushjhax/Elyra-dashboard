import {
  compare,
  fromBase,
  isPositive,
  mul,
  parseDec,
  ratio,
  ratioAtMost,
  ratioToString,
  scaleRatio,
  sub,
  toDecimalString,
  type Dec,
} from "@/lib/exitWatch/decimal";
import type { CheckStatus, ExitStep, IndicativeQuoteRef, PassingGap, ReferenceStatus } from "@/lib/exitWatch/types";

/* ---------------------------------------------------------------------------
   The exit engine. Pure — the server reads the sources (lib/exitWatch/check.ts)
   and this decides, so every rule below is tested directly.

   A position is sized at 10, 25, 50, 75 and 100 percent, each a separate
   question to Jupiter for that exact number of base units. For each size:

     reference USD = token units sold × CoinGecko token/USD
     quoted USD    = Jupiter's expected USDC × CoinGecko USDC/USD
     shortfall bps = (reference USD − quoted USD) / reference USD × 10,000

   Signed: a quote above the reference is a negative shortfall, shown as
   such rather than clipped to zero. The tolerance is checked on the exact
   fraction, never the printed figure. The passing size is the largest
   tested size at or under tolerance — and there is one only while the
   reference is fresh, because a benchmark an hour old says nothing about
   what exiting costs now.
--------------------------------------------------------------------------- */

export const EXIT_PERCENTS: readonly number[] = [10, 25, 50, 75, 100];

/** 1% — a starting point the person changes; never a recommendation. */
export const DEFAULT_TOLERANCE_BPS = "100";

/**
 * How old CoinGecko's observation may be and still serve as the benchmark.
 *
 * An on-chain price is as old as the last trade in the pool that set it. A
 * long-tail token can go quiet for a while; past fifteen minutes its "price"
 * is a historical fact rather than a market, and the check says so.
 */
export const REFERENCE_STALE_MS = 15 * 60_000;

/**
 * SOL kept back when the position is native SOL: the network fee, a
 * priority fee and, when the wallet has no USDC account yet, its rent
 * (about 0.00204 SOL). A full exit that spends these fails on-chain, so the
 * check sizes what can actually be sold.
 */
export const SOL_EXIT_RESERVE_LAMPORTS = BigInt(10_000_000);

/** Printed precision for basis points: well past anything a person reads. */
const BPS_PLACES = 8;

export interface ExitSize {
  percents: number[];
  amount: bigint;
}

/**
 * The sizes to quote. Each is a floor in base units — never rounded up past
 * what is held — and sizes that land on the same number of units are one
 * question, carrying every share they stand for.
 */
export function exitSizes(available: bigint, percents: readonly number[] = EXIT_PERCENTS): ExitSize[] {
  const sizes: ExitSize[] = [];
  const hundred = BigInt(100);
  for (const percent of percents) {
    const amount = available <= BigInt(0) ? BigInt(0) : (available * BigInt(percent)) / hundred;
    const same = sizes.find((size) => size.amount === amount);
    if (same !== undefined) same.percents.push(percent);
    else sizes.push({ percents: [percent], amount });
  }
  return sizes;
}

/** What native SOL can be sold for an exit: the balance less the reserve, never below zero. */
export function solExitAmount(lamports: bigint): bigint {
  return lamports > SOL_EXIT_RESERVE_LAMPORTS ? lamports - SOL_EXIT_RESERVE_LAMPORTS : BigInt(0);
}

/**
 * A tolerance in basis points, from a request: 0 to 10,000, at most four
 * places. A number that a float has already mangled (0.30000000000000004)
 * is refused rather than rounded into something nobody typed.
 */
export function parseTolerance(value: unknown): Dec | null {
  const text = typeof value === "number" && Number.isFinite(value) ? String(value) : typeof value === "string" ? value.trim() : null;
  if (text === null || !/^\d+(\.\d{1,4})?$/.test(text)) return null;
  const parsed = parseDec(text);
  if (parsed === null) return null;
  return compare(parsed, { n: BigInt(10_000), s: 0 }) > 0 ? null : parsed;
}

/** Whether a CoinGecko observation is too old to benchmark against. An unreadable time is stale. */
export function isStaleObservation(observedAt: string, now: number): boolean {
  const at = Date.parse(observedAt);
  return !Number.isFinite(at) || now - at > REFERENCE_STALE_MS;
}

/**
 * Which CoinGecko price benchmarks one token: the aggregate while fresh, then
 * the on-chain price while fresh, then whichever is more recent — stale, and
 * marked so. The repo's order for a mint (lib/solana/marks.ts), for a reason
 * seen live on 2026-12-08: GeckoTerminal priced USDC from junk pools 21 bps
 * under its peg, and wrapped SOL's chosen pool had not traded in two hours,
 * while CoinGecko's aggregates for both were seconds old. The on-chain price
 * is what covers a token CoinGecko does not list.
 *
 * A tokenized share reverses the first two (`prefer: "onchain"`, from
 * lib/exitWatch/shares.ts): its aggregate also blends off-chain venues no
 * Solana wallet sells on, so its own on-chain market comes first.
 */
export function chooseReading<T extends { basis: "aggregate" | "onchain"; stale: boolean; observedAt: string }>(
  reads: readonly T[],
  prefer: "aggregate" | "onchain" = "aggregate",
): T | null {
  const fresh = (basis: T["basis"]) => reads.find((read) => read.basis === basis && !read.stale);
  const chosen = prefer === "onchain" ? (fresh("onchain") ?? fresh("aggregate")) : (fresh("aggregate") ?? fresh("onchain"));
  if (chosen !== undefined) return chosen;
  return reads.reduce<T | null>((best, read) => (best === null || Date.parse(read.observedAt) > Date.parse(best.observedAt) ? read : best), null);
}

/** What Jupiter said for one size. */
export type QuoteOutcome =
  | { kind: "quoted"; outAmount: bigint; meta: Omit<IndicativeQuoteRef, "outAmount" | "outAmountDecimal"> }
  /** No route, or no output, at this size. */
  | { kind: "no_output"; message: string }
  | { kind: "rate_limited"; message: string }
  | { kind: "error"; code: string; message: string };

export interface ReferenceInput {
  status: ReferenceStatus;
  tokenUsd: Dec | null;
  usdcUsd: Dec | null;
}

export interface Evaluation {
  steps: ExitStep[];
  passing: { percents: number[]; amount: string; amountDecimal: string; shortfallBps: string } | null;
  passingGap: PassingGap | null;
}

/** Turns each size's outcome into a step, then picks the passing size. */
export function evaluate(input: {
  sizes: readonly ExitSize[];
  /** Keyed by the size's amount in base units, as a string. */
  outcomes: ReadonlyMap<string, QuoteOutcome>;
  inputDecimals: number;
  outputDecimals: number;
  reference: ReferenceInput;
  tolerance: Dec;
}): Evaluation {
  const { reference, tolerance } = input;
  const steps: ExitStep[] = input.sizes.map((size) => {
    const amount = size.amount.toString();
    const base: ExitStep = {
      percents: [...size.percents],
      amount,
      amountDecimal: toDecimalString(fromBase(size.amount, input.inputDecimals)),
      status: "zero_size",
      quote: null,
      referenceUsd: null,
      quotedUsd: null,
      differenceUsd: null,
      shortfallBps: null,
      withinTolerance: null,
      error: null,
    };
    if (size.amount <= BigInt(0)) return base;

    const units = fromBase(size.amount, input.inputDecimals);
    const referenceUsd = reference.tokenUsd === null ? null : mul(units, reference.tokenUsd);
    const withReference: ExitStep = { ...base, referenceUsd: referenceUsd === null ? null : toDecimalString(referenceUsd) };

    const outcome = input.outcomes.get(amount);
    if (outcome === undefined) {
      return { ...withReference, status: "error", error: { code: "not_asked", message: "This size was not quoted." } };
    }
    if (outcome.kind === "no_output") return { ...withReference, status: "no_route", error: { code: "no_route", message: outcome.message } };
    if (outcome.kind === "rate_limited") return { ...withReference, status: "rate_limited", error: { code: "rate_limited", message: outcome.message } };
    if (outcome.kind === "error") return { ...withReference, status: "error", error: { code: outcome.code, message: outcome.message } };

    const proceeds = fromBase(outcome.outAmount, input.outputDecimals);
    const quote: IndicativeQuoteRef = { ...outcome.meta, outAmount: outcome.outAmount.toString(), outAmountDecimal: toDecimalString(proceeds) };
    const quotedUsd = reference.usdcUsd === null ? null : mul(proceeds, reference.usdcUsd);

    let differenceUsd: Dec | null = null;
    let shortfallBps: string | null = null;
    let within: boolean | null = null;
    if (referenceUsd !== null && quotedUsd !== null && isPositive(referenceUsd)) {
      differenceUsd = sub(referenceUsd, quotedUsd);
      const shortfall = ratio(differenceUsd, referenceUsd);
      if (shortfall !== null) {
        const bps = scaleRatio(shortfall, 10_000);
        shortfallBps = ratioToString(bps, BPS_PLACES);
        within = ratioAtMost(bps, tolerance);
      }
    }
    return {
      ...withReference,
      status: "quoted",
      quote,
      quotedUsd: quotedUsd === null ? null : toDecimalString(quotedUsd),
      differenceUsd: differenceUsd === null ? null : toDecimalString(differenceUsd),
      shortfallBps,
      withinTolerance: within,
    };
  });

  /* No route at a size smaller than one Jupiter did price is its floor, not
     a missing market. */
  const largestQuoted = steps.reduce<bigint>((most, step) => (step.status === "quoted" && BigInt(step.amount) > most ? BigInt(step.amount) : most), BigInt(-1));
  for (const step of steps) {
    if (step.status === "no_route" && BigInt(step.amount) < largestQuoted) {
      step.status = "below_minimum";
      step.error = { code: "below_minimum", message: "Jupiter quotes larger sizes of this token but not this one." };
    }
  }

  return { steps, ...passingFor(steps, reference.status) };
}

function passingFor(steps: readonly ExitStep[], reference: ReferenceStatus): Pick<Evaluation, "passing" | "passingGap"> {
  const quoted = steps.filter((step) => step.status === "quoted");
  if (quoted.length === 0) return { passing: null, passingGap: "none_quoted" };
  if (reference === "stale") return { passing: null, passingGap: "stale_reference" };
  if (reference !== "fresh") return { passing: null, passingGap: "no_reference" };

  /* The largest size that passes, even if a smaller one does not: routes are
     not monotone, and the question is how much can go at once. */
  const passing = quoted
    .filter((step) => step.withinTolerance === true && step.shortfallBps !== null)
    .reduce<ExitStep | null>((best, step) => (best === null || BigInt(step.amount) > BigInt(best.amount) ? step : best), null);
  if (passing === null || passing.shortfallBps === null) return { passing: null, passingGap: "none_within_tolerance" };
  return {
    passing: { percents: [...passing.percents], amount: passing.amount, amountDecimal: passing.amountDecimal, shortfallBps: passing.shortfallBps },
    passingGap: null,
  };
}

/**
 * The check as a whole.
 *
 * `complete` — the reference is fresh, the pools were read and every size
 * got a definite answer (a quote, no route, Jupiter's floor or too small to
 * sell). `partial` — something failed, but what was learned is kept.
 * `unavailable` — nothing was learned at all.
 */
export function checkStatus(steps: readonly ExitStep[], reference: ReferenceStatus, pools: "ok" | "empty" | "error"): CheckStatus {
  const answered = steps.some((step) => step.status === "quoted" || step.status === "no_route" || step.status === "below_minimum");
  const failed = steps.some((step) => step.status === "rate_limited" || step.status === "error");
  const referenceRead = reference === "fresh" || reference === "stale";
  if (!answered && !referenceRead) return "unavailable";
  if (failed || reference !== "fresh" || pools === "error") return "partial";
  return "complete";
}
