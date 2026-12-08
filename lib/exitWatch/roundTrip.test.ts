import { describe, expect, it } from "vitest";
import { parseDec, type Dec } from "@/lib/exitWatch/decimal";
import type { QuoteOutcome, ReferenceInput } from "@/lib/exitWatch/engine";
import { parseSizeRequest } from "@/lib/exitWatch/request";
import { gapWithin, markBelowMinimum, parseBuyInput, parseBuyInputs, roundTripRow, roundTripStatus } from "@/lib/exitWatch/roundTrip";

/* Size a buy's arithmetic: inputs held to their bounds, the gap in exact
   base units (positive and negative), the verdict at the boundary, failed
   legs kept to their own row, and the split against CoinGecko adding up. */

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const WIF = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const d = (text: string): Dec => parseDec(text) as Dec;

function quoted(outAmount: bigint): QuoteOutcome {
  return {
    kind: "quoted",
    outAmount,
    meta: { minOutAmount: null, router: "iris", routeLabels: ["Meteora DLMM"], feeBps: 5, feeMint: USDC, priceImpactPct: "0.1", requestId: "req", networkFees: null, quotedAt: "2026-12-08T12:00:00.000Z" },
  };
}
const noRoute: QuoteOutcome = { kind: "no_output", message: "Jupiter found no route for this pair at this size." };
const limited: QuoteOutcome = { kind: "rate_limited", message: "Rate limited." };

const FRESH: ReferenceInput = { status: "fresh", tokenUsd: d("0.12"), usdcUsd: d("1") };
const NONE: ReferenceInput = { status: "error", tokenUsd: null, usdcUsd: null };

/** 1,000 USDC in (6 decimals); the token has 6 decimals too. */
function row(buy: QuoteOutcome, sell: QuoteOutcome | null, over: { amount?: bigint; tolerance?: string; reference?: ReferenceInput } = {}) {
  return roundTripRow({
    amount: over.amount ?? BigInt(1_000_000_000),
    tokenMint: WIF,
    usdcMint: USDC,
    tokenDecimals: 6,
    usdcDecimals: 6,
    buy,
    sell,
    reference: over.reference ?? FRESH,
    tolerance: d(over.tolerance ?? "100"),
  });
}

describe("inputs", () => {
  it("reads a typed USDC amount exactly, and says why one is refused", () => {
    expect(parseBuyInput("1,000.5")).toEqual({ amount: BigInt(1_000_500_000) });
    expect(parseBuyInput("1")).toEqual({ amount: BigInt(1_000_000) });
    expect(parseBuyInput("0.99")).toEqual({ problem: "too_small" });
    expect(parseBuyInput("1000000.000001")).toEqual({ problem: "too_large" });
    expect(parseBuyInput("1.0000001")).toEqual({ problem: "too_precise" });
    expect(parseBuyInput("1e3")).toEqual({ problem: "format" });
    expect(parseBuyInput("-5")).toEqual({ problem: "format" });
  });

  it("takes one to three amounts, collapses repeats and sorts them", () => {
    expect(parseBuyInputs(["5000", "100", "100.000000"])).toEqual({ amounts: [BigInt(100_000_000), BigInt(5_000_000_000)] });
    expect(parseBuyInputs([])).toMatchObject({ code: "invalid_inputs" });
    expect(parseBuyInputs(["1", "2", "3", "4"])).toMatchObject({ code: "invalid_inputs" });
    expect(parseBuyInputs([100])).toMatchObject({ code: "invalid_inputs" });
    expect(parseBuyInputs("100")).toMatchObject({ code: "invalid_inputs" });
  });

  it("parses a request: a sample with fixed sizes for anyone, a token with sizes otherwise", () => {
    expect(parseSizeRequest({ sample: "wif" })).toMatchObject({ kind: "sample", sampleId: "wif" });
    expect(parseSizeRequest({ sample: "wif", inputsUsdc: ["5"] })).toMatchObject({ code: "invalid_body" });
    expect(parseSizeRequest({ sample: "nope" })).toMatchObject({ code: "unknown_sample" });
    expect(parseSizeRequest({ symbol: "jup", inputsUsdc: ["10"] })).toMatchObject({ kind: "symbol", symbol: "JUP", inputs: [BigInt(10_000_000)] });
    expect(parseSizeRequest({ mint: "sol", inputsUsdc: ["10"] })).toMatchObject({ kind: "symbol", symbol: "SOL" });
    expect(parseSizeRequest({ mint: WIF, inputsUsdc: ["10", "20"] })).toMatchObject({ kind: "mint", mint: WIF });
    expect(parseSizeRequest({ mint: "not a mint", inputsUsdc: ["10"] })).toMatchObject({ code: "invalid_mint" });
    expect(parseSizeRequest({ mint: WIF })).toMatchObject({ code: "invalid_inputs" });
    expect(parseSizeRequest({ mint: WIF, symbol: "WIF", inputsUsdc: ["10"] })).toMatchObject({ code: "invalid_body" });
    expect(parseSizeRequest({ sample: "wif", toleranceBps: "10001" })).toMatchObject({ code: "invalid_tolerance" });
  });
});

describe("a round trip", () => {
  it("chains the legs in base units and measures a loss as a positive gap", () => {
    /* 1,000 USDC buys 8,111.498557 WIF; selling exactly those returns 995.804321 USDC. */
    const result = row(quoted(BigInt(8_111_498_557)), quoted(BigInt(995_804_321)));
    expect(result.status).toBe("complete");
    expect(result.tokens).toEqual({ amount: "8111498557", amountDecimal: "8111.498557" });
    expect(result.sell.inAmount).toBe(result.tokens?.amount);
    expect(result.sell.inAmountDecimal).toBe("8111.498557");
    expect(result.buy).toMatchObject({ side: "buy", inputMint: USDC, outputMint: WIF, inAmount: "1000000000", inAmountDecimal: "1000" });
    expect(result.proceeds).toEqual({ amount: "995804321", amountDecimal: "995.804321" });
    expect(result.gap).toEqual({ amount: "4195679", amountDecimal: "4.195679", bps: "41.95679", pct: "0.4195679" });
    expect(result.withinTolerance).toBe(true);
  });

  it("measures a round trip that returns more than it costs as a negative gap, always within tolerance", () => {
    const result = row(quoted(BigInt(8_000_000_000)), quoted(BigInt(1_000_250_000)), { tolerance: "0" });
    expect(result.gap).toEqual({ amount: "-250000", amountDecimal: "-0.25", bps: "-2.5", pct: "-0.025" });
    expect(result.withinTolerance).toBe(true);
  });

  it("decides the verdict on exact units: a gap of exactly the tolerance passes, one unit more fails", () => {
    /* 1,000 USDC at 100 bps is exactly 10 USDC. */
    expect(row(quoted(BigInt(1)), quoted(BigInt(990_000_000))).withinTolerance).toBe(true);
    expect(row(quoted(BigInt(1)), quoted(BigInt(989_999_999))).withinTolerance).toBe(false);
    expect(gapWithin("10000000", "1000000000", "100")).toBe(true);
    expect(gapWithin("10000001", "1000000000", "100")).toBe(false);
    expect(gapWithin("-1", "1000000000", "0")).toBe(true);
    expect(gapWithin(null, "1000000000", "100")).toBeNull();
    expect(gapWithin("5", "0", "100")).toBeNull();
  });

  it("splits the gap between the legs against CoinGecko, and the parts add up", () => {
    /* WIF at $0.12: 8,250 tokens are worth $990 against $1,000 paid, and sell back for $985. */
    const result = row(quoted(BigInt(8_250_000_000)), quoted(BigInt(985_000_000)));
    expect(result.split).toEqual({
      inputUsd: "1000",
      tokensUsd: "990",
      proceedsUsd: "985",
      buyUsd: "10",
      sellUsd: "5",
      buyBps: "100",
      sellBps: "50",
    });
    expect(Number(result.split?.buyBps) + Number(result.split?.sellBps)).toBe(Number(result.gap?.bps));
    expect(row(quoted(BigInt(8_250_000_000)), quoted(BigInt(985_000_000)), { reference: NONE }).split).toBeNull();
  });
});

describe("failed legs", () => {
  it("keeps what the buy leg returned when the sale back is not quoted", () => {
    const result = row(quoted(BigInt(8_000_000_000)), noRoute);
    expect(result.status).toBe("sell_failed");
    expect(result.tokens?.amount).toBe("8000000000");
    expect(result.sell).toMatchObject({ status: "no_route", inAmount: "8000000000", quote: null });
    expect(result.proceeds).toBeNull();
    expect(result.gap).toBeNull();
    expect(result.withinTolerance).toBeNull();
  });

  it("leaves the sell leg unasked when there was nothing to sell", () => {
    const result = row(limited, null);
    expect(result.status).toBe("buy_failed");
    expect(result.buy).toMatchObject({ status: "rate_limited", inAmount: "1000000000" });
    expect(result.sell).toMatchObject({ status: "not_asked", inAmount: null });
    /* A sell outcome passed for a buy that failed is ignored rather than trusted. */
    expect(row(noRoute, quoted(BigInt(5))).sell.status).toBe("not_asked");
  });

  it("names a no-route below a quoted size of the same side as Jupiter's floor", () => {
    const rows = markBelowMinimum([
      row(noRoute, null, { amount: BigInt(1_000_000) }),
      row(quoted(BigInt(8_000_000_000)), noRoute, { amount: BigInt(1_000_000_000) }),
      row(quoted(BigInt(80_000_000_000)), quoted(BigInt(9_000_000_000)), { amount: BigInt(10_000_000_000) }),
    ]);
    expect(rows[0]?.buy.status).toBe("below_minimum");
    expect(rows[1]?.sell.status).toBe("below_minimum");
    expect(rows[2]?.status).toBe("complete");
    /* With nothing larger quoted, no route stays no route. */
    expect(markBelowMinimum([row(noRoute, null)])[0]?.buy.status).toBe("no_route");
  });

  it("reports the whole run: complete, partial with any answer, unavailable with none", () => {
    const done = row(quoted(BigInt(8)), quoted(BigInt(990_000_000)));
    expect(roundTripStatus([done, done])).toBe("complete");
    expect(roundTripStatus([done, row(limited, null)])).toBe("partial");
    expect(roundTripStatus([row(noRoute, null)])).toBe("partial");
    expect(roundTripStatus([row(limited, null), row({ kind: "error", code: "upstream_unavailable", message: "x" }, null)])).toBe("unavailable");
  });
});
