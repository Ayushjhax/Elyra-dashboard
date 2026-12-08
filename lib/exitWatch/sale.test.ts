import { describe, expect, it } from "vitest";
import { fixtureStep } from "@/lib/exitWatch/__fixtures__/check";
import { holdingCheck } from "@/lib/exitWatch/__fixtures__/sale";
import {
  exactAmount,
  isLinkRefusal,
  ORDER_FRESH_MS,
  orderFresh,
  requestMatches,
  saleable,
  saleStep,
  SELECTION_TTL_MS,
  selectionLive,
} from "@/lib/exitWatch/sale";
import { SEAL_TTL_MS } from "@/lib/exitWatch/seal";
import { toBaseUnits } from "@/lib/solana/amount";

/* The pure rules a sale reviewed from Exit Watch is held to: which rows can
   be sold, when the swap dialog's request is still the selected sale, and
   how long a selection and an order stay usable. */

const WIF = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";

describe("which sizes can be reviewed for sale", () => {
  it("is any size Jupiter quoted, within tolerance or over it", () => {
    expect(saleable(fixtureStep("1", "0.000001", [1]))).toBe(true);
    expect(saleable(fixtureStep("1", "0.000001", [1], { withinTolerance: false }))).toBe(true);
    for (const status of ["zero_size", "below_minimum", "no_route", "rate_limited", "error"] as const) {
      expect(saleable(fixtureStep("1", "0.000001", [1], { status, quote: null }))).toBe(false);
    }
    expect(saleable(fixtureStep("0", "0", [1]))).toBe(false);
  });

  it("finds a check's row by its exact base units only", () => {
    const check = holdingCheck();
    expect(saleStep(check, "250000000")?.percents).toEqual([25]);
    expect(saleStep(check, "500000000")).toBeNull(); // no route
    expect(saleStep(check, "250000001")).toBeNull();
    expect(saleStep(check, "250")).toBeNull();
  });
});

describe("whether the swap dialog still asks for the selected sale", () => {
  const listed = { swap: { from: "WIF", to: "USDC" as const, amount: "250" }, amount: "250000000", decimals: 6 };
  const byMint = { swap: { from: WIF, to: "USDC" as const, amount: "250" }, amount: "250000000", decimals: 6 };

  it("matches the same token, into USDC, for the same base units", () => {
    expect(requestMatches({ fromSymbol: "WIF", toSymbol: "USDC", amount: "250" }, listed)).toBe(true);
    expect(requestMatches({ fromSymbol: "wif", toSymbol: "usdc", amount: "250.000000" }, listed)).toBe(true);
    expect(requestMatches({ fromSymbol: "", fromMint: ` ${WIF} `, toSymbol: "USDC", amount: "250" }, byMint)).toBe(true);
  });

  it("does not match a changed amount, token or output", () => {
    expect(requestMatches({ fromSymbol: "WIF", toSymbol: "USDC", amount: "249.999999" }, listed)).toBe(false);
    expect(requestMatches({ fromSymbol: "WIF", toSymbol: "USDC", amount: "" }, listed)).toBe(false);
    expect(requestMatches({ fromSymbol: "BONK", toSymbol: "USDC", amount: "250" }, listed)).toBe(false);
    expect(requestMatches({ fromSymbol: "WIF", toSymbol: "USDT", amount: "250" }, listed)).toBe(false);
    expect(requestMatches({ fromSymbol: "WIF", toSymbol: "", toMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", amount: "250" }, listed)).toBe(false);
    expect(requestMatches({ fromSymbol: "", fromMint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", toSymbol: "USDC", amount: "250" }, byMint)).toBe(false);
    expect(requestMatches({ fromSymbol: "WIF", toSymbol: "USDC", amount: "250" }, byMint)).toBe(false);
  });
});

describe("amounts and time limits", () => {
  it("fills the dialog with a decimal that converts back to exactly the selected base units", () => {
    const cases: Array<[string, number]> = [
      ["1", 0],
      ["250000000", 6],
      ["1", 9],
      ["123456789012345678", 9],
      ["990000000000000001", 18],
      ["10", 1],
    ];
    for (const [amount, decimals] of cases) {
      const text = exactAmount(amount, decimals);
      expect(text).not.toMatch(/e/i);
      expect(toBaseUnits(text, decimals)).toBe(amount);
    }
  });

  it("keeps a selection linkable exactly as long as its check could be saved", () => {
    expect(SELECTION_TTL_MS).toBe(SEAL_TTL_MS);
    const now = Date.parse("2026-12-08T12:00:00.000Z");
    expect(selectionLive("2026-12-08T12:00:01.000Z", now)).toBe(true);
    expect(selectionLive("2026-12-08T12:00:00.000Z", now)).toBe(false);
    expect(selectionLive("not a time", now)).toBe(false);
  });

  it("sends an order only within a minute of its quote", () => {
    const now = Date.parse("2026-12-08T12:00:00.000Z");
    expect(orderFresh(new Date(now - ORDER_FRESH_MS).toISOString(), now)).toBe(true);
    expect(orderFresh(new Date(now - ORDER_FRESH_MS - 1).toISOString(), now)).toBe(false);
    expect(orderFresh(new Date(now + 60_000).toISOString(), now)).toBe(false);
    expect(orderFresh("not a time", now)).toBe(false);
  });

  it("knows which refusals concern only the link", () => {
    expect(isLinkRefusal("balance_changed")).toBe(true);
    expect(isLinkRefusal("stale_selection")).toBe(true);
    expect(isLinkRefusal("insufficient_funds")).toBe(false);
    expect(isLinkRefusal(undefined)).toBe(false);
  });
});
