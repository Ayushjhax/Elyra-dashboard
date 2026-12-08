import { describe, expect, it } from "vitest";
import {
  buyBody,
  buyDraftFrom,
  buyMode,
  checkBody,
  exitSelectionFor,
  exitWatchHref,
  formatBps,
  formatTokenAmount,
  formatTolerance,
  formatUsdcAmount,
  groupDigits,
  headlineStep,
  initialBuyDraft,
  isAboveReference,
  lamportsAsSol,
  OTHER_TOKEN,
  positionLabel,
  quotedKey,
  selectionFrom,
  selectionKey,
  selectionOf,
  sharesLabel,
  shortMint,
  sizeBuyHref,
  USDC_MINT,
  WSOL_MINT,
} from "@/lib/exitWatch/present";
import type { ExitStep } from "@/lib/exitWatch/types";

/* How Exit Watch's figures and addresses reach the screen: rounding only for
   the eye, the selection in the URL, and which Portfolio rows get an entry. */

const WIF = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const params = (query: string) => new URLSearchParams(query);

function step(over: Partial<ExitStep>): ExitStep {
  return {
    percents: [100],
    amount: "1000",
    amountDecimal: "0.001",
    status: "quoted",
    quote: null,
    referenceUsd: null,
    quotedUsd: null,
    differenceUsd: null,
    shortfallBps: null,
    withinTolerance: null,
    error: null,
    ...over,
  };
}

describe("figures", () => {
  it("rounds basis points for the eye only, and never prints a sign", () => {
    expect(formatBps("38.41234")).toBe("38.4");
    expect(formatBps("4.256")).toBe("4.26");
    expect(formatBps("-12.25")).toBe("12.3");
    expect(formatBps("-0.001")).toBe("0.00");
    expect(formatBps("1234.5")).toBe("1,234.5");
  });

  it("prints a tolerance as it was set, not to a shortfall's places", () => {
    expect(formatTolerance("100")).toBe("100");
    expect(formatTolerance("12.5")).toBe("12.5");
    expect(formatTolerance("0.0001")).toBe("0.0001");
    expect(formatTolerance("10000")).toBe("10,000");
  });

  it("reads a negative shortfall as a quote above the reference", () => {
    expect(isAboveReference({ shortfallBps: "-3.2" })).toBe(true);
    expect(isAboveReference({ shortfallBps: "0" })).toBe(false);
    expect(isAboveReference({ shortfallBps: null })).toBe(false);
  });

  it("gives small amounts more places, never past the token's decimals", () => {
    expect(formatTokenAmount("400000", 6)).toBe("400,000");
    expect(formatTokenAmount("1.23456789", 9)).toBe("1.2346");
    expect(formatTokenAmount("0.000012345", 9)).toBe("0.00001235");
    expect(formatTokenAmount("0.123456", 2)).toBe("0.12");
    expect(formatTokenAmount("not a number", 6)).toBe("not a number");
  });

  it("labels the shares a size stands for", () => {
    expect(sharesLabel([10])).toBe("10%");
    expect(sharesLabel([10, 25])).toBe("10% · 25%");
  });

  it("leads with the full exit, else the largest quoted size", () => {
    const full = step({ percents: [100], amount: "100" });
    const half = step({ percents: [50], amount: "50" });
    expect(headlineStep([half, full])).toBe(full);
    const unrouted = step({ percents: [100], amount: "100", status: "no_route" });
    expect(headlineStep([step({ percents: [25], amount: "25" }), half, unrouted])).toBe(half);
    expect(headlineStep([step({ percents: [100], status: "error" })])?.status).toBe("error");
    expect(headlineStep([])).toBeNull();
  });
});

describe("names", () => {
  it("names a verified token by symbol and an unverified one by its address", () => {
    expect(positionLabel({ symbol: "WIF", mint: WIF, verified: true })).toBe("WIF");
    expect(positionLabel({ symbol: "WIF", mint: WIF, verified: false })).toBe("EKpQ…zcjm");
    expect(shortMint("short")).toBe("short");
  });
});

describe("the URL", () => {
  it("reads a sample or a mint, SOL in any case", () => {
    expect(selectionFrom(params("sample=wif"))).toEqual({ kind: "sample", id: "wif" });
    expect(selectionFrom(params(`mint=${WIF}`))).toEqual({ kind: "mint", mint: WIF });
    expect(selectionFrom(params("mint=sol"))).toEqual({ kind: "mint", mint: "SOL" });
    expect(selectionFrom(params("sample=%20&mint="))).toBeNull();
    expect(selectionFrom(params(""))).toBeNull();
  });

  it("asks for a run only when told to, and only with a selection", () => {
    expect(exitWatchHref({ kind: "sample", id: "goat" })).toBe("/exit-watch?sample=goat");
    expect(exitWatchHref({ kind: "mint", mint: "SOL" }, { run: true })).toBe("/exit-watch?mint=SOL&run=1");
    expect(exitWatchHref(null, { run: true })).toBe("/exit-watch");
  });

  it("round-trips a position through its selection", () => {
    const native = selectionOf({ kind: "holding", sampleId: null, native: true, mint: WSOL_MINT });
    expect(native).toEqual({ kind: "mint", mint: "SOL" });
    expect(selectionFrom(params(exitWatchHref(native).split("?")[1] ?? ""))).toEqual(native);
    expect(selectionOf({ kind: "sample", sampleId: "wif", native: false, mint: WIF })).toEqual({ kind: "sample", id: "wif" });
    expect(selectionKey(native)).not.toBe(selectionKey({ kind: "mint", mint: WSOL_MINT }));
  });

  it("builds the check's request body", () => {
    expect(checkBody({ kind: "sample", id: "wif" }, "50")).toEqual({ sample: "wif", toleranceBps: "50" });
    expect(checkBody({ kind: "mint", mint: "SOL" }, "100")).toEqual({ mint: "SOL", toleranceBps: "100" });
  });
});

describe("Size a buy's form", () => {
  const base = { ...initialBuyDraft("wif", "100"), mode: "token" as const };

  it("fills from an arrival link, and only from one naming a buy", () => {
    expect(buyDraftFrom(params("tab=buy&buySample=goat"), base)).toMatchObject({ mode: "sample", sampleId: "goat" });
    expect(buyDraftFrom(params("tab=buy&buyToken=sol"), base)).toMatchObject({ mode: "token", token: "SOL", mint: "" });
    expect(buyDraftFrom(params(`tab=buy&buyToken=${WIF}`), base)).toMatchObject({ mode: "token", token: OTHER_TOKEN, mint: WIF });
    expect(buyDraftFrom(params("tab=buy&buyToken=jup"), base)).toMatchObject({ mode: "token", token: "JUP" });
    expect(buyDraftFrom(params("tab=buy"), base)).toBeNull();
    /* A link from a check round-trips to the same form. */
    expect(buyDraftFrom(params(sizeBuyHref({ kind: "mint", mint: WIF }).split("?")[1] ?? ""), base)).toMatchObject({ token: OTHER_TOKEN, mint: WIF });
    expect(sizeBuyHref({ kind: "sample", id: "wif" })).toBe("/exit-watch?tab=buy&buySample=wif");
  });

  it("follows sign-in until a mode is picked", () => {
    const fresh = initialBuyDraft("wif", "100");
    expect(buyMode(fresh, false)).toBe("sample");
    expect(buyMode(fresh, true)).toBe("token");
    expect(buyMode({ ...fresh, mode: "sample" }, true)).toBe("sample");
    expect(fresh).toMatchObject({ token: "SOL", inputs: ["100", "1000", "10000"] });
  });

  it("builds the request, skipping blanks and refusing what the server would", () => {
    expect(buyBody({ ...base, mode: "sample" })).toEqual({ body: { sample: "wif", toleranceBps: "100" } });
    expect(buyBody({ ...base, inputs: ["1,000", "", " 50 "] })).toEqual({ body: { symbol: "SOL", inputsUsdc: ["1000", "50"], toleranceBps: "100" } });
    expect(buyBody({ ...base, token: OTHER_TOKEN, mint: WIF })).toMatchObject({ body: { mint: WIF } });
    expect(buyBody({ ...base, token: OTHER_TOKEN, mint: "not a mint" })).toEqual({ problem: "bad_mint" });
    expect(buyBody({ ...base, inputs: ["", "", ""] })).toEqual({ problem: "no_inputs" });
    expect(buyBody({ ...base, inputs: ["100", "0.5", ""] })).toEqual({ problem: "bad_input" });
  });

  it("keys what was quoted by token and exact sizes, never by tolerance", () => {
    const quoted = (inputs: [string, string, string], tolerance = "100") => {
      const built = buyBody({ ...base, inputs, tolerance });
      if (!("body" in built)) throw new Error("expected a body");
      return quotedKey(built.body);
    };
    expect(quoted(["100", "1000", ""])).toBe(quoted(["1000", "100.000000", "100"], "250"));
    expect(quoted(["100", "1000", ""])).not.toBe(quoted(["100", "1000.000001", ""]));
    expect(quotedKey({ sample: "wif", toleranceBps: "5" })).toBe(quotedKey({ sample: "wif", toleranceBps: "500" }));
  });

  it("groups an exact amount without rounding it, and keeps a small USDC gap readable", () => {
    expect(groupDigits("8111498.557001")).toBe("8,111,498.557001");
    expect(groupDigits("-0.25")).toBe("−0.25");
    expect(groupDigits("999")).toBe("999");
    expect(formatUsdcAmount("995.804321")).toBe("995.80");
    expect(formatUsdcAmount("0.004195")).toBe("0.004195");
    expect(formatUsdcAmount("0.25")).toBe("0.2500");
    expect(formatUsdcAmount("-4.195679")).toBe("−4.20");
  });

  it("states a network fee in SOL exactly", () => {
    expect(lamportsAsSol("5000")).toBe("0.000005");
    expect(lamportsAsSol("2039280")).toBe("0.00203928");
    expect(lamportsAsSol("-1")).toBeNull();
  });
});

describe("Portfolio's entry", () => {
  const holding = { venue: "wallet", chain: "Solana", quantity: 3 };

  it("opens native SOL, wrapped SOL and any token but USDC — unverified included", () => {
    expect(exitSelectionFor({ ...holding, address: null, symbol: "SOL" })).toEqual({ kind: "mint", mint: "SOL" });
    expect(exitSelectionFor({ ...holding, address: WSOL_MINT, symbol: "SOL" })).toEqual({ kind: "mint", mint: "SOL" });
    expect(exitSelectionFor({ ...holding, address: WIF, symbol: "WIF" })).toEqual({ kind: "mint", mint: WIF });
    expect(exitSelectionFor({ ...holding, address: USDC_MINT, symbol: "USDC" })).toBeNull();
  });

  it("skips an empty balance, another chain and a venue's balance", () => {
    expect(exitSelectionFor({ ...holding, address: WIF, symbol: "WIF", quantity: 0 })).toBeNull();
    expect(exitSelectionFor({ ...holding, chain: "Ethereum", address: "0xabc", symbol: "ETH" })).toBeNull();
    expect(exitSelectionFor({ ...holding, venue: "hyperliquid", address: null, symbol: "SOL" })).toBeNull();
  });
});
