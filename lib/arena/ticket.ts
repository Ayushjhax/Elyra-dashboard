import { LIMITS, PAPER_COSTS, netPnl, paperFill } from "@/lib/autotrade/rules";

/* ---------------------------------------------------------------------------
   The Arena's paper ticket, in figures. Pure.

   The plan is what a trade's review judges (lib/arena/review.ts measures it
   in R, the planned risk), so the ticket shows it before anything is sent:
   the target against the stop, as a ratio. Its costs are the paper engine's
   own (`PAPER_COSTS` through `paperFill` and `netPnl`), never a separate
   estimate, so what the ticket says a round trip costs is what a paper fill
   will charge.
--------------------------------------------------------------------------- */

const within = (value: number, min: number, max: number) => Number.isFinite(value) && value >= min && value <= max;

/**
 * The planned reward against the planned risk — 4% target over 2% stop is
 * 2 — or null when either is outside what an order may carry.
 */
export function plannedRatio(takeProfitPct: number, stopLossPct: number): number | null {
  if (!within(takeProfitPct, LIMITS.minTakeProfitPct, LIMITS.maxTakeProfitPct)) return null;
  if (!within(stopLossPct, LIMITS.minStopLossPct, LIMITS.maxStopLossPct)) return null;
  return takeProfitPct / stopLossPct;
}

/** "2:1", "1.5:1", "1.33:1". */
export function ratioText(ratio: number): string {
  return `${Number(ratio.toFixed(2)).toString()}:1`;
}

/**
 * What a paper round trip of `sizeUsd` costs if the price does not move:
 * slippage on the entry and the exit fill, and the taker fee on both legs.
 * The same either side. Null for a size an order may not have.
 */
export function roundTripCostUsd(sizeUsd: number): number | null {
  if (!within(sizeUsd, LIMITS.minSizeUsd, LIMITS.maxSizeUsd)) return null;
  const mid = 1;
  const entry = paperFill("long", "entry", mid);
  const exit = paperFill("long", "exit", mid);
  return -netPnl("long", sizeUsd / entry, entry, exit);
}

export const PAPER_FEE_PCT = PAPER_COSTS.takerFeePct;
export const PAPER_SLIPPAGE_PCT = PAPER_COSTS.slippagePct;
