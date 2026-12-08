import { compare, fromBase, parseDec, ratio, ratioToString, scaleRatio, sub, toDecimalString, type Dec } from "@/lib/exitWatch/decimal";
import type { ExitCheck, ExitStep, LiquidityEventRef, PoolEventsStatus, SavedCheck, SourceRef, StepStatus } from "@/lib/exitWatch/types";

/* ---------------------------------------------------------------------------
   Comparing two saved exit checks of one position. Pure, and client-safe.

   Two checks are compared only when they price the same thing: the same
   chain, the same mint, the same output token at the same decimals. Within
   that, a size is compared only with the SAME exact input amount in base
   units — never 50% against 50% when the position changed size between
   checks, because selling 400 tokens and selling 500 are different
   questions. A size tested in only one check is listed as such, beside the
   comparison and never inside it.

   For a matched size the change is exact: quoted proceeds in output base
   units (after − before), and the shortfall in basis points (after −
   before), each read from the stored figures without rounding. A pool's
   reported reserves are compared only for the SAME pool address in both
   checks. A fall in reported USD reserves is an observation — a falling
   price lowers reserves as surely as a withdrawal does — and is described as
   a withdrawal only when the later check holds a recorded `remove` event for
   that pool between the two checks' times (lib/exitWatch/evidence.ts).
--------------------------------------------------------------------------- */

export type Incomparable = "different_chain" | "different_mint" | "different_output" | "same_check";

/** What one side of the comparison stands on: its saved check, time and sources. */
export interface ComparisonSide {
  id: string;
  checkedAt: string;
  savedAt: string;
  kind: ExitCheck["position"]["kind"];
  sampleId: string | null;
  /** The position size the check tested shares of. */
  positionAmount: string;
  positionAmountDecimal: string;
  referenceFetchedAt: string | null;
  poolsFetchedAt: string | null;
  sources: { reference: SourceRef; pools: SourceRef; quotes: SourceRef };
}

export interface StepSide {
  percents: number[];
  status: StepStatus;
  /** Output base units Jupiter expected to deliver; null when it did not quote. */
  outAmount: string | null;
  outAmountDecimal: string | null;
  shortfallBps: string | null;
  withinTolerance: boolean | null;
  quotedAt: string | null;
}

export interface MatchedSize {
  /** The exact input, base units, the same on both sides. */
  amount: string;
  amountDecimal: string;
  before: StepSide;
  after: StepSide;
  /** after − before, output base units and units, signed. Null unless both sides quoted. */
  proceedsChange: { amount: string; amountDecimal: string; pct: string | null } | null;
  /** after − before, basis points, exact. Null unless both sides have a shortfall. */
  shortfallChangeBps: string | null;
  /** Higher proceeds are better. Null unless both sides quoted. */
  direction: "better" | "worse" | "unchanged" | null;
}

export interface UnmatchedSize {
  side: "before" | "after";
  amount: string;
  amountDecimal: string;
  percents: number[];
  status: StepStatus;
}

export type ReserveReading = "declined" | "rose" | "unchanged" | "unreported";

/** How completely the later check's recorded events cover the time between the two checks. */
export type EventCoverage =
  /** Every recorded event since the earlier check is in the later check. */
  | "complete"
  /** The later check holds one page of events and older ones in the window may be missing. */
  | "partial"
  /** The later check read no events for this pool (its DEX is not recorded, or the read failed). */
  | "none";

export interface PoolComparison {
  address: string;
  name: string;
  dex: { id: string; name: string | null } | null;
  url: string;
  accountUrl: string;
  beforeReserveUsd: string | null;
  afterReserveUsd: string | null;
  /** after − before, USD, exact. Null unless both report reserves. */
  changeUsd: string | null;
  /** The change as a percent of the earlier reserve, eight places. */
  changePct: string | null;
  reading: ReserveReading;
  /** Liquidity events recorded for this pool after the earlier check and up to the later one, newest first. */
  events: LiquidityEventRef[];
  /** Recorded removes among them: the only grounds for calling a decline a withdrawal. */
  removals: LiquidityEventRef[];
  coverage: EventCoverage;
  /** The later check's event read for this pool, as it stood. */
  eventsStatus: PoolEventsStatus | null;
}

export interface CheckComparison {
  before: ComparisonSide;
  after: ComparisonSide;
  output: { mint: string; symbol: "USDC"; decimals: number };
  /** Sizes tested at the same exact input in both, ascending. */
  matched: MatchedSize[];
  /** Sizes tested in only one of the two, ascending — shown, never compared. */
  unmatched: UnmatchedSize[];
  /** Pools in both checks' top pools, by the later check's rank. */
  pools: PoolComparison[];
  /** Pool addresses in only one check's top pools: nothing to compare them with. */
  poolsOnlyBefore: string[];
  poolsOnlyAfter: string[];
  /** The two positions differ in size, so their percentage steps are different inputs. */
  positionChanged: boolean;
}

export type ComparisonResult = { ok: true; comparison: CheckComparison } | { ok: false; reason: Incomparable };

function side(saved: SavedCheck): ComparisonSide {
  const { check } = saved;
  return {
    id: saved.id,
    checkedAt: check.checkedAt,
    savedAt: saved.savedAt,
    kind: check.position.kind,
    sampleId: check.position.sampleId,
    positionAmount: check.position.amount,
    positionAmountDecimal: check.position.amountDecimal,
    referenceFetchedAt: check.reference.fetchedAt,
    poolsFetchedAt: check.pools.fetchedAt,
    sources: { reference: check.sources.reference, pools: check.sources.pools, quotes: check.sources.quotes },
  };
}

function stepSide(step: ExitStep): StepSide {
  const quoted = step.status === "quoted" && step.quote !== null;
  return {
    percents: step.percents,
    status: step.status,
    outAmount: quoted ? step.quote!.outAmount : null,
    outAmountDecimal: quoted ? step.quote!.outAmountDecimal : null,
    shortfallBps: step.shortfallBps,
    withinTolerance: step.withinTolerance,
    quotedAt: step.quote?.quotedAt ?? null,
  };
}

function baseUnits(text: string | null): bigint | null {
  return text !== null && /^\d+$/.test(text) ? BigInt(text) : null;
}

function matchedSize(before: ExitStep, after: ExitStep, decimals: number): MatchedSize {
  const a = stepSide(before);
  const b = stepSide(after);
  const beforeOut = baseUnits(a.outAmount);
  const afterOut = baseUnits(b.outAmount);
  let proceedsChange: MatchedSize["proceedsChange"] = null;
  let direction: MatchedSize["direction"] = null;
  if (beforeOut !== null && afterOut !== null) {
    const delta = afterOut - beforeOut;
    const share = beforeOut === BigInt(0) ? null : ratio(fromBase(delta, 0), fromBase(beforeOut, 0));
    proceedsChange = {
      amount: delta.toString(),
      amountDecimal: toDecimalString(fromBase(delta, decimals)),
      pct: share === null ? null : ratioToString(scaleRatio(share, 100), 8),
    };
    direction = delta > BigInt(0) ? "better" : delta < BigInt(0) ? "worse" : "unchanged";
  }
  const beforeBps = a.shortfallBps === null ? null : parseDec(a.shortfallBps);
  const afterBps = b.shortfallBps === null ? null : parseDec(b.shortfallBps);
  return {
    amount: before.amount,
    amountDecimal: before.amountDecimal,
    before: a,
    after: b,
    proceedsChange,
    shortfallChangeBps: beforeBps !== null && afterBps !== null ? toDecimalString(sub(afterBps, beforeBps)) : null,
    direction,
  };
}

function byAmount<T extends { amount: string }>(rows: T[]): T[] {
  return [...rows].sort((x, y) => {
    const a = BigInt(x.amount);
    const b = BigInt(y.amount);
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

function reserveDec(text: string | null): Dec | null {
  return text === null ? null : parseDec(text);
}

/** Events recorded after `from` and up to `to`, and how completely the later check covers that window. */
function eventsBetween(check: ExitCheck, pool: string, from: number, to: number): Pick<PoolComparison, "events" | "removals" | "coverage" | "eventsStatus"> {
  const read = check.pools.events?.find((entry) => entry.pool === pool);
  if (read === undefined) return { events: [], removals: [], coverage: "none", eventsStatus: null };
  if (read.status !== "ok" && read.status !== "empty") return { events: [], removals: [], coverage: "none", eventsStatus: read.status };
  const events = read.events.filter((event) => {
    const at = Date.parse(event.at);
    return Number.isFinite(at) && at > from && at <= to;
  });
  const oldest = read.events.reduce<number | null>((min, event) => {
    const at = Date.parse(event.at);
    return Number.isFinite(at) && (min === null || at < min) ? at : min;
  }, null);
  /* One page, newest first: if CoinGecko holds older events and the oldest in the page is still inside the window, the window may hold more. */
  const coverage: EventCoverage = read.more && (oldest === null || oldest > from) ? "partial" : "complete";
  return { events, removals: events.filter((event) => event.kind === "remove"), coverage, eventsStatus: read.status };
}

function poolComparisons(before: ExitCheck, after: ExitCheck): Pick<CheckComparison, "pools" | "poolsOnlyBefore" | "poolsOnlyAfter"> {
  const earlier = new Map(before.pools.pools.map((pool) => [pool.address, pool]));
  const later = new Set(after.pools.pools.map((pool) => pool.address));
  const from = Date.parse(before.checkedAt);
  const to = Date.parse(after.checkedAt);
  const pools: PoolComparison[] = [];
  for (const pool of after.pools.pools) {
    const prior = earlier.get(pool.address);
    if (prior === undefined) continue;
    const a = reserveDec(prior.reserveUsd);
    const b = reserveDec(pool.reserveUsd);
    let changeUsd: string | null = null;
    let changePct: string | null = null;
    let reading: ReserveReading = "unreported";
    if (a !== null && b !== null) {
      const delta = sub(b, a);
      changeUsd = toDecimalString(delta);
      const share = ratio(delta, a);
      changePct = share === null ? null : ratioToString(scaleRatio(share, 100), 8);
      const order = compare(b, a);
      reading = order < 0 ? "declined" : order > 0 ? "rose" : "unchanged";
    }
    pools.push({
      address: pool.address,
      name: pool.name,
      dex: pool.dex,
      url: pool.url,
      accountUrl: pool.accountUrl,
      beforeReserveUsd: prior.reserveUsd,
      afterReserveUsd: pool.reserveUsd,
      changeUsd,
      changePct,
      reading,
      ...eventsBetween(after, pool.address, from, to),
    });
  }
  return {
    pools,
    poolsOnlyBefore: before.pools.pools.filter((pool) => !later.has(pool.address)).map((pool) => pool.address),
    poolsOnlyAfter: after.pools.pools.filter((pool) => !earlier.has(pool.address)).map((pool) => pool.address),
  };
}

/** Why two saved checks cannot be compared, or null when they can. */
export function incomparable(a: SavedCheck, b: SavedCheck): Incomparable | null {
  if (a.id === b.id || a.digest === b.digest) return "same_check";
  if (a.chain !== b.chain) return "different_chain";
  if (a.check.position.mint !== b.check.position.mint) return "different_mint";
  if (a.check.output.mint !== b.check.output.mint || a.check.output.decimals !== b.check.output.decimals) return "different_output";
  return null;
}

/**
 * Compares two saved checks of one position, earlier as `before` whichever
 * order they are given in.
 */
export function compareChecks(first: SavedCheck, second: SavedCheck): ComparisonResult {
  const reason = incomparable(first, second);
  if (reason !== null) return { ok: false, reason };
  const [earlier, later] = Date.parse(first.check.checkedAt) <= Date.parse(second.check.checkedAt) ? [first, second] : [second, first];
  const before = earlier.check;
  const after = later.check;
  const decimals = after.output.decimals;

  const laterSteps = new Map(after.steps.map((step) => [step.amount, step]));
  const earlierAmounts = new Set(before.steps.map((step) => step.amount));
  const matched: MatchedSize[] = [];
  const unmatched: UnmatchedSize[] = [];
  for (const step of before.steps) {
    const twin = laterSteps.get(step.amount);
    if (twin === undefined) unmatched.push({ side: "before", amount: step.amount, amountDecimal: step.amountDecimal, percents: step.percents, status: step.status });
    else matched.push(matchedSize(step, twin, decimals));
  }
  for (const step of after.steps) {
    if (!earlierAmounts.has(step.amount)) unmatched.push({ side: "after", amount: step.amount, amountDecimal: step.amountDecimal, percents: step.percents, status: step.status });
  }

  return {
    ok: true,
    comparison: {
      before: side(earlier),
      after: side(later),
      output: after.output,
      matched: byAmount(matched),
      unmatched: byAmount(unmatched),
      ...poolComparisons(before, after),
      positionChanged: before.position.amount !== after.position.amount,
    },
  };
}

/** The saved checks that can be compared with `anchor`: same chain, mint and output, not itself. */
export function comparableWith(anchor: SavedCheck, checks: readonly SavedCheck[]): SavedCheck[] {
  return checks.filter((saved) => incomparable(anchor, saved) === null);
}
