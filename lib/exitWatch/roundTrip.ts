import { compare, fromBase, mul, parseDec, ratio, ratioAtMost, ratioToString, scaleRatio, sub, toDecimalString, type Dec, type Ratio } from "@/lib/exitWatch/decimal";
import type { QuoteOutcome, ReferenceInput } from "@/lib/exitWatch/engine";
import type { CheckStatus, LegStatus, RoundTripLeg, RoundTripRow } from "@/lib/exitWatch/types";
import { fromBaseUnits, toBaseUnits } from "@/lib/solana/amount";

/* ---------------------------------------------------------------------------
   Size a buy — the round-trip arithmetic. Pure, and client-safe.

   For each USDC amount: a buy leg (USDC → token) and a sell leg (token →
   USDC) for EXACTLY the token base units the buy leg returned, so the gap is
   one market's two sides at one moment, not two unrelated sizes. The gap is
   USDC in against USDC out, in the same base units, so it needs no price;
   CoinGecko's prices only say where the gap sits (the split).

   A row stands alone: a buy leg that found no route leaves its sell leg
   unasked and its row failed, and leaves every other row as it was.
--------------------------------------------------------------------------- */

/** Circle's USDC on Solana has six decimals; inputs are validated at that precision. */
export const USDC_DECIMALS = 6;
/** At most this many sizes per run: two quotes each. */
export const BUY_INPUT_LIMIT = 3;
/** Inputs are held between these, in USDC. */
export const BUY_INPUT_MIN_USDC = "1";
export const BUY_INPUT_MAX_USDC = "1000000";

/** Why one typed amount is refused. */
export type BuyInputProblem = "format" | "too_precise" | "too_small" | "too_large";

/** One typed USDC amount as base units, or why not. Commas are allowed; nothing is rounded. */
export function parseBuyInput(text: string, decimals: number = USDC_DECIMALS): { amount: bigint } | { problem: BuyInputProblem } {
  const typed = text.trim().replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(typed)) return { problem: "format" };
  const fraction = typed.split(".")[1] ?? "";
  if (fraction.length > decimals) return { problem: "too_precise" };
  const base = toBaseUnits(typed, decimals);
  const min = BigInt(toBaseUnits(BUY_INPUT_MIN_USDC, decimals) as string);
  const max = BigInt(toBaseUnits(BUY_INPUT_MAX_USDC, decimals) as string);
  if (base === null || BigInt(base) < min) return { problem: "too_small" };
  if (BigInt(base) > max) return { problem: "too_large" };
  return { amount: BigInt(base) };
}

/**
 * A request's inputs: one to three amounts, each a decimal string, held to
 * the bounds above. Repeats collapse; the result is ascending, so rows read
 * smallest first and a no-route below a quoted size can be named as a floor.
 */
export function parseBuyInputs(values: unknown, decimals: number = USDC_DECIMALS): { amounts: bigint[] } | { error: string; code: "invalid_inputs" } {
  const refuse = (error: string) => ({ error, code: "invalid_inputs" as const });
  if (!Array.isArray(values) || values.length === 0) return refuse("Give one to three USDC amounts.");
  if (values.length > BUY_INPUT_LIMIT) return refuse(`At most ${BUY_INPUT_LIMIT} USDC amounts per run.`);
  const amounts = new Set<bigint>();
  for (const value of values) {
    if (typeof value !== "string") return refuse("Each USDC amount must be a decimal string.");
    const parsed = parseBuyInput(value, decimals);
    if ("problem" in parsed) {
      return refuse(
        parsed.problem === "too_small"
          ? `Each amount must be at least ${BUY_INPUT_MIN_USDC} USDC.`
          : parsed.problem === "too_large"
            ? `Each amount must be at most ${BUY_INPUT_MAX_USDC} USDC.`
            : parsed.problem === "too_precise"
              ? `USDC has ${decimals} decimal places; an amount cannot have more.`
              : "Each USDC amount must be a plain decimal number.",
      );
    }
    amounts.add(parsed.amount);
  }
  return { amounts: [...amounts].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)) };
}

/** gap / input, as a fraction of two integers in the same base units. */
function gapRatio(gap: bigint, input: bigint): Ratio | null {
  return input > BigInt(0) ? { num: gap, den: input } : null;
}

/**
 * Whether a gap is at or under a tolerance in basis points, decided on the
 * exact base units — so the page can re-judge a result as the tolerance
 * changes, with the same answer the server would give, without asking
 * Jupiter again. A negative gap is always within. Null when there is no gap
 * or the tolerance is not a number.
 */
export function gapWithin(gapAmount: string | null, inputAmount: string, toleranceBps: string): boolean | null {
  if (gapAmount === null || !/^-?\d+$/.test(gapAmount) || !/^\d+$/.test(inputAmount)) return null;
  const tolerance = parseDec(toleranceBps);
  const fraction = gapRatio(BigInt(gapAmount), BigInt(inputAmount));
  if (tolerance === null || fraction === null) return null;
  return ratioAtMost(scaleRatio(fraction, 10_000), tolerance);
}

function legStatusOf(outcome: QuoteOutcome): LegStatus {
  switch (outcome.kind) {
    case "quoted":
      return "quoted";
    case "no_output":
      return "no_route";
    case "rate_limited":
      return "rate_limited";
    default:
      return "error";
  }
}

function legOf(
  side: RoundTripLeg["side"],
  inputMint: string,
  outputMint: string,
  inAmount: bigint | null,
  inDecimals: number,
  outDecimals: number,
  outcome: QuoteOutcome | null,
): RoundTripLeg {
  const asked = inAmount === null ? null : { inAmount: inAmount.toString(), inAmountDecimal: fromBaseUnits(inAmount, inDecimals) };
  if (outcome === null || asked === null) {
    return { side, inputMint, outputMint, status: "not_asked", inAmount: null, inAmountDecimal: null, quote: null, error: null };
  }
  if (outcome.kind === "quoted") {
    return {
      side,
      inputMint,
      outputMint,
      status: "quoted",
      ...asked,
      quote: { ...outcome.meta, outAmount: outcome.outAmount.toString(), outAmountDecimal: fromBaseUnits(outcome.outAmount, outDecimals) },
      error: null,
    };
  }
  return {
    side,
    inputMint,
    outputMint,
    status: legStatusOf(outcome),
    ...asked,
    quote: null,
    error: { code: outcome.kind === "error" ? outcome.code : outcome.kind, message: outcome.message },
  };
}

function bps(value: Ratio): string {
  return ratioToString(scaleRatio(value, 10_000), 8);
}

/**
 * One size's round trip. The sell leg's input is the buy leg's output —
 * `sell` must have been asked for exactly that amount, which the runner
 * guarantees and this records (`sell.inAmount === tokens.amount`).
 */
export function roundTripRow(input: {
  amount: bigint;
  tokenMint: string;
  usdcMint: string;
  tokenDecimals: number;
  usdcDecimals: number;
  buy: QuoteOutcome;
  /** Null when the buy leg returned nothing to sell. */
  sell: QuoteOutcome | null;
  reference: ReferenceInput;
  tolerance: Dec;
}): RoundTripRow {
  const { amount, tokenMint, usdcMint, tokenDecimals, usdcDecimals, reference, tolerance } = input;
  const bought = input.buy.kind === "quoted" ? input.buy.outAmount : null;
  const sell = bought === null ? null : input.sell;
  const sold = sell !== null && sell.kind === "quoted" ? sell.outAmount : null;

  const buyLeg = legOf("buy", usdcMint, tokenMint, amount, usdcDecimals, tokenDecimals, input.buy);
  const sellLeg = legOf("sell", tokenMint, usdcMint, bought, tokenDecimals, usdcDecimals, sell);

  let gap: RoundTripRow["gap"] = null;
  let withinTolerance: boolean | null = null;
  if (sold !== null) {
    const difference = amount - sold;
    const fraction = gapRatio(difference, amount) as Ratio;
    gap = {
      amount: difference.toString(),
      amountDecimal: fromBaseUnits(difference, usdcDecimals),
      bps: bps(fraction),
      pct: ratioToString(scaleRatio(fraction, 100), 8),
    };
    withinTolerance = ratioAtMost(scaleRatio(fraction, 10_000), tolerance);
  }

  let split: RoundTripRow["split"] = null;
  if (bought !== null && sold !== null && reference.tokenUsd !== null && reference.usdcUsd !== null && (reference.status === "fresh" || reference.status === "stale")) {
    const inputUsd = mul(fromBase(amount, usdcDecimals), reference.usdcUsd);
    const tokensUsd = mul(fromBase(bought, tokenDecimals), reference.tokenUsd);
    const proceedsUsd = mul(fromBase(sold, usdcDecimals), reference.usdcUsd);
    const buyUsd = sub(inputUsd, tokensUsd);
    const sellUsd = sub(tokensUsd, proceedsUsd);
    const buyShare = ratio(buyUsd, inputUsd);
    const sellShare = ratio(sellUsd, inputUsd);
    if (buyShare !== null && sellShare !== null && compare(inputUsd, { n: BigInt(0), s: 0 }) > 0) {
      split = {
        inputUsd: toDecimalString(inputUsd),
        tokensUsd: toDecimalString(tokensUsd),
        proceedsUsd: toDecimalString(proceedsUsd),
        buyUsd: toDecimalString(buyUsd),
        sellUsd: toDecimalString(sellUsd),
        buyBps: bps(buyShare),
        sellBps: bps(sellShare),
      };
    }
  }

  return {
    input: { amount: amount.toString(), amountDecimal: fromBaseUnits(amount, usdcDecimals) },
    status: bought === null ? "buy_failed" : sold === null ? "sell_failed" : "complete",
    buy: buyLeg,
    sell: sellLeg,
    tokens: bought === null ? null : { amount: bought.toString(), amountDecimal: fromBaseUnits(bought, tokenDecimals) },
    proceeds: sold === null ? null : { amount: sold.toString(), amountDecimal: fromBaseUnits(sold, usdcDecimals) },
    gap,
    withinTolerance,
    split,
  };
}

/**
 * A leg with no route below a size the same side did quote is Jupiter's
 * floor, not a missing market — named `below_minimum`, as an exit step is.
 */
export function markBelowMinimum(rows: readonly RoundTripRow[]): RoundTripRow[] {
  const quotedSizes = (side: "buy" | "sell") =>
    rows.flatMap((row) => (row[side].status === "quoted" && row[side].inAmount !== null ? [BigInt(row[side].inAmount)] : []));
  const floors = { buy: quotedSizes("buy"), sell: quotedSizes("sell") };
  const relabel = (leg: RoundTripLeg): RoundTripLeg => {
    if (leg.status !== "no_route" || leg.inAmount === null) return leg;
    const asked = BigInt(leg.inAmount);
    if (!floors[leg.side].some((size) => size > asked)) return leg;
    return {
      ...leg,
      status: "below_minimum",
      error: { code: "below_minimum", message: "Jupiter quotes larger sizes of this pair but not this one." },
    };
  };
  return rows.map((row) => ({ ...row, buy: relabel(row.buy), sell: relabel(row.sell) }));
}

/**
 * `complete` — every row has both legs. `unavailable` — no leg anywhere got
 * an answer (every question was rate-limited or failed). `partial` otherwise.
 */
export function roundTripStatus(rows: readonly RoundTripRow[]): CheckStatus {
  if (rows.length > 0 && rows.every((row) => row.status === "complete")) return "complete";
  const answered = rows.some((row) =>
    [row.buy, row.sell].some((leg) => leg.status === "quoted" || leg.status === "no_route" || leg.status === "below_minimum"),
  );
  return answered ? "partial" : "unavailable";
}
