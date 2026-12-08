import { describe, expect, it } from "vitest";
import { compare, fromBase, parseDec, ratio, ratioAtMost, ratioToString, scaleRatio, toDecimalString, type Dec } from "@/lib/exitWatch/decimal";
import {
  checkStatus,
  chooseReading,
  evaluate,
  exitSizes,
  isStaleObservation,
  parseTolerance,
  REFERENCE_STALE_MS,
  solExitAmount,
  type ExitSize,
  type QuoteOutcome,
  type ReferenceInput,
} from "@/lib/exitWatch/engine";
import { parseCheckRequest } from "@/lib/exitWatch/request";
import { EXIT_SAMPLES, sampleById } from "@/lib/exitWatch/samples";
import { assetByMint } from "@/lib/trade";

/* Exit Watch's arithmetic and rules, with no provider in sight: sizes in base
   units, exact shortfalls, the tolerance boundary, and what a partial or
   failed check still says. */

const d = (text: string): Dec => {
  const parsed = parseDec(text);
  if (parsed === null) throw new Error(`not a decimal: ${text}`);
  return parsed;
};

const fresh = (tokenUsd: string, usdcUsd = "1"): ReferenceInput => ({ status: "fresh", tokenUsd: d(tokenUsd), usdcUsd: d(usdcUsd) });

function quoted(outAmount: bigint): QuoteOutcome {
  return {
    kind: "quoted",
    outAmount,
    meta: { minOutAmount: null, router: "iris", routeLabels: ["Meteora DLMM"], feeBps: 5, feeMint: null, priceImpactPct: "0.1", requestId: "req", networkFees: null, quotedAt: "2026-12-08T12:00:00.000Z" },
  };
}

const NO_ROUTE: QuoteOutcome = { kind: "no_output", message: "Jupiter found no route for this pair at this size." };

/** Evaluates `sizes` with one outcome per amount, 6-decimal token into 6-decimal USDC. */
function run(sizes: ExitSize[], outcomes: Record<string, QuoteOutcome>, reference: ReferenceInput, tolerance = "100", decimals = { input: 6, output: 6 }) {
  return evaluate({
    sizes,
    outcomes: new Map(Object.entries(outcomes)),
    inputDecimals: decimals.input,
    outputDecimals: decimals.output,
    reference,
    tolerance: d(tolerance),
  });
}

describe("exact decimals", () => {
  it("reads plain, signed and exponent forms exactly", () => {
    expect(toDecimalString(d("1.2e-7"))).toBe("0.00000012");
    expect(toDecimalString(d("-0.0042"))).toBe("-0.0042");
    expect(toDecimalString(d("2.50e3"))).toBe("2500");
    expect(toDecimalString(d("0.000000000000000000000000000123"))).toBe("0.000000000000000000000000000123");
  });

  it("refuses anything that is not a number rather than guessing", () => {
    for (const text of ["", ".", "-", "NaN", "1,000", "1.2.3", "Infinity", "0x10"]) expect(parseDec(text)).toBeNull();
  });

  it("scales base units without a float", () => {
    expect(toDecimalString(fromBase(BigInt("123456789012345678901"), 9))).toBe("123456789012.345678901");
    expect(toDecimalString(fromBase(BigInt(1), 9))).toBe("0.000000001");
  });

  it("prints a ratio rounded half away from zero, and compares it unrounded", () => {
    expect(ratioToString({ num: BigInt(2), den: BigInt(3) }, 4)).toBe("0.6667");
    expect(ratioToString({ num: BigInt(-2), den: BigInt(3) }, 4)).toBe("-0.6667");
    expect(ratioToString({ num: BigInt(5), den: BigInt(100_000) }, 4)).toBe("0.0001");
    expect(ratioToString({ num: BigInt(-5), den: BigInt(100_000) }, 4)).toBe("-0.0001");
    /* 100.0000000001 bps prints as 100 at eight places and still fails a 100 bps tolerance. */
    const justOver = scaleRatio(ratio(d("0.010000000000001"), d("1")) as NonNullable<ReturnType<typeof ratio>>, 10_000);
    expect(ratioToString(justOver, 8)).toBe("100");
    expect(ratioAtMost(justOver, d("100"))).toBe(false);
    expect(ratio(d("1"), d("0"))).toBeNull();
  });
});

describe("exitSizes", () => {
  it("sizes a position at each share, in base units, flooring", () => {
    expect(exitSizes(BigInt(1_000_001))).toEqual([
      { percents: [10], amount: BigInt(100_000) },
      { percents: [25], amount: BigInt(250_000) },
      { percents: [50], amount: BigInt(500_000) },
      { percents: [75], amount: BigInt(750_000) },
      { percents: [100], amount: BigInt(1_000_001) },
    ]);
  });

  it("asks once for shares that land on the same number of units, carrying all of them", () => {
    expect(exitSizes(BigInt(3))).toEqual([
      { percents: [10, 25], amount: BigInt(0) },
      { percents: [50], amount: BigInt(1) },
      { percents: [75], amount: BigInt(2) },
      { percents: [100], amount: BigInt(3) },
    ]);
    expect(exitSizes(BigInt(1))).toEqual([
      { percents: [10, 25, 50, 75], amount: BigInt(0) },
      { percents: [100], amount: BigInt(1) },
    ]);
  });

  it("keeps an empty position as one zero size", () => {
    expect(exitSizes(BigInt(0))).toEqual([{ percents: [10, 25, 50, 75, 100], amount: BigInt(0) }]);
  });

  it("keeps native SOL's reserve back and never goes below zero", () => {
    expect(solExitAmount(BigInt(1_010_000_000))).toBe(BigInt(1_000_000_000));
    expect(solExitAmount(BigInt(10_000_000))).toBe(BigInt(0));
    expect(solExitAmount(BigInt(4_000))).toBe(BigInt(0));
  });
});

describe("parseTolerance", () => {
  it("takes 0 to 10,000 basis points with at most four places", () => {
    expect(parseTolerance("100")).toEqual(d("100"));
    expect(parseTolerance(50.5)).toEqual(d("50.5"));
    expect(parseTolerance("0")).toEqual(d("0"));
    expect(parseTolerance("10000")).toEqual(d("10000"));
    expect(parseTolerance(" 12.3456 ")).toEqual(d("12.3456"));
  });

  it("refuses what nobody typed, and anything out of range", () => {
    for (const value of ["10000.0001", "-1", "1e2", "abc", "", "12.34567", 0.30000000000000004, Number.NaN, null, true]) {
      expect(parseTolerance(value)).toBeNull();
    }
  });
});

describe("isStaleObservation", () => {
  const now = Date.parse("2026-12-08T12:00:00.000Z");
  it("accepts an observation exactly at the limit and refuses one a millisecond past it", () => {
    expect(isStaleObservation(new Date(now - REFERENCE_STALE_MS).toISOString(), now)).toBe(false);
    expect(isStaleObservation(new Date(now - REFERENCE_STALE_MS - 1).toISOString(), now)).toBe(true);
  });
  it("treats an unreadable time as stale", () => {
    expect(isStaleObservation("yesterday", now)).toBe(true);
  });
});

describe("chooseReading", () => {
  const read = (basis: "aggregate" | "onchain", stale: boolean, observedAt: string) => ({ basis, stale, observedAt });
  it("takes the fresh aggregate, then the fresh on-chain price, then the newer stale one", () => {
    const aggFresh = read("aggregate", false, "2026-12-08T11:59:00.000Z");
    const chainFresh = read("onchain", false, "2026-12-08T11:59:50.000Z");
    const aggOld = read("aggregate", true, "2026-12-08T11:30:00.000Z");
    const chainOld = read("onchain", true, "2026-12-08T10:00:00.000Z");
    expect(chooseReading([chainFresh, aggFresh])).toBe(aggFresh);
    expect(chooseReading([aggOld, chainFresh])).toBe(chainFresh);
    expect(chooseReading([chainOld, aggOld])).toBe(aggOld);
    expect(chooseReading([chainOld])).toBe(chainOld);
    expect(chooseReading([])).toBeNull();
  });
});

describe("evaluate: units and the formula", () => {
  const one = [{ percents: [100], amount: BigInt(1_500_000) }];

  it("prices the units sold at CoinGecko's price and the USDC at CoinGecko's USDC price", () => {
    /* 1.5 tokens at $2 is $3; 2.97 USDC at $1 is $2.97; 0.03/3 is 100 bps. */
    const { steps } = run(one, { "1500000": quoted(BigInt(2_970_000)) }, fresh("2"));
    expect(steps[0]).toMatchObject({
      amountDecimal: "1.5",
      status: "quoted",
      referenceUsd: "3",
      quotedUsd: "2.97",
      differenceUsd: "0.03",
      shortfallBps: "100",
      withinTolerance: true,
    });
    expect(steps[0]?.quote).toMatchObject({ outAmount: "2970000", outAmountDecimal: "2.97", router: "iris" });
  });

  it("values USDC at its own price, not at a dollar", () => {
    const { steps } = run(one, { "1500000": quoted(BigInt(2_970_000)) }, fresh("2", "0.999"));
    expect(steps[0]?.quotedUsd).toBe("2.96703");
    expect(steps[0]?.differenceUsd).toBe("0.03297");
    expect(steps[0]?.shortfallBps).toBe("109.9");
  });

  it("keeps a quote above the reference as a negative shortfall", () => {
    const { steps, passing } = run(one, { "1500000": quoted(BigInt(3_030_000)) }, fresh("2"));
    expect(steps[0]?.differenceUsd).toBe("-0.03");
    expect(steps[0]?.shortfallBps).toBe("-100");
    expect(steps[0]?.withinTolerance).toBe(true);
    expect(passing?.shortfallBps).toBe("-100");
  });

  it("handles different input and output decimals", () => {
    /* 2 SOL (9 decimals) at $140.5 is $281; 280.719 USDC (6 decimals). */
    const { steps } = run([{ percents: [100], amount: BigInt(2_000_000_000) }], { "2000000000": quoted(BigInt(280_719_000)) }, fresh("140.5"), "100", { input: 9, output: 6 });
    expect(steps[0]).toMatchObject({ amountDecimal: "2", referenceUsd: "281", quotedUsd: "280.719", differenceUsd: "0.281", shortfallBps: "10" });
  });
});

describe("evaluate: the tolerance boundary", () => {
  const one = [{ percents: [100], amount: BigInt(1) }];
  const decimals = { input: 0, output: 15 };

  it("passes a shortfall exactly at tolerance", () => {
    const result = run(one, { "1": quoted(BigInt("990000000000000")) }, fresh("1"), "100", decimals);
    expect(result.steps[0]?.shortfallBps).toBe("100");
    expect(result.steps[0]?.withinTolerance).toBe(true);
    expect(result.passing?.percents).toEqual([100]);
  });

  it("fails a shortfall a hair over tolerance even when it prints as exactly the tolerance", () => {
    const result = run(one, { "1": quoted(BigInt("989999999999999")) }, fresh("1"), "100", decimals);
    expect(result.steps[0]?.shortfallBps).toBe("100");
    expect(result.steps[0]?.withinTolerance).toBe(false);
    expect(result.passing).toBeNull();
    expect(result.passingGap).toBe("none_within_tolerance");
  });

  it("checks a fractional tolerance exactly", () => {
    const at = run(one, { "1": quoted(BigInt("994999950000000")) }, fresh("1"), "50.0005", decimals);
    expect(at.steps[0]?.shortfallBps).toBe("50.0005");
    expect(at.steps[0]?.withinTolerance).toBe(true);
    expect(run(one, { "1": quoted(BigInt("994999950000000")) }, fresh("1"), "50.0004", decimals).steps[0]?.withinTolerance).toBe(false);
  });
});

describe("evaluate: the passing size", () => {
  /* 1,000 tokens at $1, sized 100/250/500/750/1000; proceeds set each shortfall. */
  const sizes = exitSizes(BigInt(1_000_000_000));
  const proceeds = (usdc: string) => quoted(BigInt(Math.round(Number(usdc) * 1_000_000)));

  it("is the largest size within tolerance, even past a smaller one that fails", () => {
    const { steps, passing, passingGap } = run(
      sizes,
      {
        "100000000": proceeds("99.8"), // 20 bps
        "250000000": proceeds("248.75"), // 50 bps
        "500000000": proceeds("492.5"), // 150 bps
        "750000000": proceeds("743.25"), // 90 bps
        "1000000000": proceeds("970"), // 300 bps
      },
      fresh("1"),
    );
    expect(steps.map((step) => step.withinTolerance)).toEqual([true, true, false, true, false]);
    expect(passing).toEqual({ percents: [75], amount: "750000000", amountDecimal: "750", shortfallBps: "90" });
    expect(passingGap).toBeNull();
  });

  it("carries every share a merged size stands for", () => {
    const { steps, passing } = run(exitSizes(BigInt(3)), { "1": quoted(BigInt(1_000_000)), "2": quoted(BigInt(2_000_000)), "3": quoted(BigInt(3_000_000)) }, fresh("1"), "100", { input: 0, output: 6 });
    expect(steps[0]).toMatchObject({ percents: [10, 25], amount: "0", status: "zero_size", quote: null, shortfallBps: null });
    expect(steps).toHaveLength(4);
    expect(passing?.percents).toEqual([100]);
  });

  it("is withheld while the reference is stale, though the figures stand", () => {
    const { steps, passing, passingGap } = run(sizes, Object.fromEntries(sizes.map((size) => [size.amount.toString(), proceeds(String(Number(size.amount) / 1e6))])), {
      ...fresh("1"),
      status: "stale",
    });
    expect(steps.every((step) => step.shortfallBps === "0")).toBe(true);
    expect(passing).toBeNull();
    expect(passingGap).toBe("stale_reference");
  });

  it("is absent without a reference price, and nothing is decided", () => {
    const { steps, passing, passingGap } = run([{ percents: [100], amount: BigInt(1_000_000) }], { "1000000": quoted(BigInt(990_000)) }, { status: "missing", tokenUsd: null, usdcUsd: d("1") });
    expect(steps[0]).toMatchObject({ status: "quoted", referenceUsd: null, quotedUsd: "0.99", shortfallBps: null, withinTolerance: null });
    expect(passing).toBeNull();
    expect(passingGap).toBe("no_reference");
  });
});

describe("evaluate: no route, floors and failures", () => {
  const sizes = exitSizes(BigInt(1_000_000_000));

  it("calls a missing quote below a quoted size Jupiter's floor, not a missing market", () => {
    const { steps } = run(
      sizes,
      { "100000000": NO_ROUTE, "250000000": NO_ROUTE, "500000000": quoted(BigInt(499_000_000)), "750000000": quoted(BigInt(748_000_000)), "1000000000": NO_ROUTE },
      fresh("1"),
    );
    expect(steps.map((step) => step.status)).toEqual(["below_minimum", "below_minimum", "quoted", "quoted", "no_route"]);
    expect(steps[0]?.error?.code).toBe("below_minimum");
    expect(steps[4]?.error?.code).toBe("no_route");
  });

  it("reports no route at every size as an answer, with no passing size", () => {
    const outcomes = Object.fromEntries(sizes.map((size) => [size.amount.toString(), NO_ROUTE]));
    const { steps, passing, passingGap } = run(sizes, outcomes, fresh("1"));
    expect(steps.every((step) => step.status === "no_route" && step.referenceUsd !== null)).toBe(true);
    expect(passing).toBeNull();
    expect(passingGap).toBe("none_quoted");
    expect(checkStatus(steps, "fresh", "ok")).toBe("complete");
  });

  it("keeps what was learned when some sizes fail", () => {
    const { steps, passing } = run(
      sizes,
      {
        "100000000": quoted(BigInt(99_900_000)),
        "250000000": { kind: "rate_limited", message: "Rate limited." },
        "500000000": quoted(BigInt(499_000_000)),
        "750000000": { kind: "error", code: "upstream_timeout", message: "Timed out." },
      },
      fresh("1"),
    );
    expect(steps.map((step) => step.status)).toEqual(["quoted", "rate_limited", "quoted", "error", "error"]);
    expect(steps[4]?.error?.code).toBe("not_asked");
    expect(passing?.percents).toEqual([50]);
    expect(checkStatus(steps, "fresh", "ok")).toBe("partial");
  });
});

describe("checkStatus", () => {
  const step = (status: string) => ({ status }) as Parameters<typeof checkStatus>[0][number];

  it("is complete only with a fresh reference, pools read and every size answered", () => {
    expect(checkStatus([step("quoted"), step("below_minimum"), step("zero_size")], "fresh", "ok")).toBe("complete");
    expect(checkStatus([step("quoted")], "fresh", "empty")).toBe("complete");
    expect(checkStatus([step("quoted")], "fresh", "error")).toBe("partial");
    expect(checkStatus([step("quoted")], "stale", "ok")).toBe("partial");
    expect(checkStatus([step("quoted")], "error", "ok")).toBe("partial");
  });

  it("is unavailable when nothing at all was learned", () => {
    expect(checkStatus([step("error"), step("rate_limited")], "error", "error")).toBe("unavailable");
    expect(checkStatus([step("error")], "missing", "ok")).toBe("unavailable");
    /* A price read alone is still something learned. */
    expect(checkStatus([step("error")], "fresh", "ok")).toBe("partial");
  });
});

describe("parseCheckRequest", () => {
  const MINT = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";

  it("takes a sample or a mint, with the default tolerance", () => {
    expect(parseCheckRequest({ sample: "wif" })).toEqual({ kind: "sample", sampleId: "wif", tolerance: d("100") });
    expect(parseCheckRequest({ mint: MINT, toleranceBps: "25.5" })).toEqual({ kind: "holding", mint: MINT, tolerance: d("25.5") });
    expect(parseCheckRequest({ mint: "sol" })).toMatchObject({ kind: "holding", mint: "SOL" });
  });

  it("refuses both, neither, an unknown sample, a bad mint and a bad tolerance", () => {
    expect(parseCheckRequest({ sample: "wif", mint: MINT })).toMatchObject({ code: "invalid_body" });
    expect(parseCheckRequest({})).toMatchObject({ code: "invalid_body" });
    expect(parseCheckRequest(null)).toMatchObject({ code: "invalid_body" });
    expect(parseCheckRequest([])).toMatchObject({ code: "invalid_body" });
    expect(parseCheckRequest({ sample: "bonk" })).toMatchObject({ code: "unknown_sample" });
    expect(parseCheckRequest({ mint: "not-a-mint" })).toMatchObject({ code: "invalid_mint" });
    expect(parseCheckRequest({ sample: "wif", toleranceBps: "20000" })).toMatchObject({ code: "invalid_tolerance" });
  });

  it("has no field that sizes a check", () => {
    /* An amount in the body is ignored, not honoured. */
    expect(parseCheckRequest({ mint: MINT, amount: "999999999999" })).toEqual({ kind: "holding", mint: MINT, tolerance: d("100") });
  });
});

describe("samples", () => {
  it("are verified tokens, matched to Elyra's list by mint", () => {
    for (const sample of EXIT_SAMPLES) {
      const listed = assetByMint(sample.mint);
      expect(listed?.symbol).toBe(sample.symbol);
      expect(listed?.name).toBe(sample.name);
      expect(compare(d(sample.quantity), d("0"))).toBe(1);
      expect(sampleById(sample.id)).toBe(sample);
    }
    expect(new Set(EXIT_SAMPLES.map((sample) => sample.id)).size).toBe(EXIT_SAMPLES.length);
  });
});
