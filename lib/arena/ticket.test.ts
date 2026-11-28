import { describe, expect, it } from "vitest";
import { HANDLE_PATTERN, normaliseHandle, profileProblem } from "@/lib/arena/profile";
import { CONFIDENCE_MAX, CONFIDENCE_MIN, nextRating } from "@/lib/arena/puzzle";
import { plannedRatio, ratioText, roundTripCostUsd } from "@/lib/arena/ticket";
import { validateMarketOrder } from "@/lib/autotrade/orders";
import { PAPER_COSTS, netPnl, paperFill } from "@/lib/autotrade/rules";

/* The Arena's shared rules: the profile's, the puzzle's confidence range and the paper ticket's figures. */

describe("profileProblem — one rule for the server, the Ladder and the League", () => {
  it("stores a handle trimmed and lowercased", () => {
    expect(normaliseHandle("  Trader_01 ")).toBe("trader_01");
    expect(normaliseHandle("   ")).toBeNull();
    expect(HANDLE_PATTERN.test("trader_01")).toBe(true);
  });

  it("refuses what the server refuses, in the server's words", () => {
    expect(profileProblem({ handle: "ab", public: false })).toBe("A handle is 3–20 letters, numbers or underscores.");
    expect(profileProblem({ handle: "has space", public: false })).toBe("A handle is 3–20 letters, numbers or underscores.");
    expect(profileProblem({ handle: "x".repeat(21), public: false })).not.toBeNull();
    expect(profileProblem({ handle: "", public: true })).toBe("Choose a handle to go public.");
    expect(profileProblem({ handle: "", public: false })).toBeNull();
    expect(profileProblem({ handle: "Good_Name", public: true })).toBeNull();
  });

  it("asks for a handle when one is required, as a league does", () => {
    expect(profileProblem({ handle: "", public: false, required: true })).toMatch(/^Choose a handle/);
  });
});

describe("the puzzle's confidence range", () => {
  it("is 50 to 99, and 50 never moves a rating", () => {
    expect([CONFIDENCE_MIN, CONFIDENCE_MAX]).toEqual([50, 99]);
    expect(nextRating(1500, CONFIDENCE_MIN, true)).toBe(1500);
    expect(nextRating(1500, CONFIDENCE_MIN, false)).toBe(1500);
  });

  it("gains a little when right and costs a lot when wrong at high confidence", () => {
    const gain = nextRating(1500, 90, true) - 1500;
    const loss = 1500 - nextRating(1500, 90, false);
    expect(gain).toBeGreaterThan(0);
    expect(gain).toBeCloseTo(7.68, 2);
    expect(loss).toBeCloseTo(17.92, 2);
  });
});

describe("the paper ticket", () => {
  it("shows a 4% target over a 2% stop as 2:1", () => {
    expect(ratioText(plannedRatio(4, 2)!)).toBe("2:1");
    expect(ratioText(plannedRatio(3, 2)!)).toBe("1.5:1");
    expect(ratioText(plannedRatio(4, 3)!)).toBe("1.33:1");
  });

  it("shows no ratio for a plan an order may not carry", () => {
    expect(plannedRatio(4, 0)).toBeNull();
    expect(plannedRatio(Number.NaN, 2)).toBeNull();
    expect(plannedRatio(4, 30)).toBeNull();
  });

  it("costs a round trip exactly what the paper engine charges", () => {
    const entry = paperFill("long", "entry", 1);
    const exit = paperFill("long", "exit", 1);
    expect(roundTripCostUsd(1000)).toBeCloseTo(-netPnl("long", 1000 / entry, entry, exit), 10);
    /* About two fills of slippage and two legs of fee. */
    expect(roundTripCostUsd(1000)!).toBeCloseTo(1000 * 2 * ((PAPER_COSTS.slippagePct + PAPER_COSTS.takerFeePct) / 100), 1);
    expect(roundTripCostUsd(5)).toBeNull();
  });

  it("validates as the trade route does, in the reader's words", () => {
    const order = { coin: "BTC", side: "long", sizeUsd: 1000, leverage: 2.5, takeProfitPct: 4, stopLossPct: 2, mode: "paper" };
    expect(validateMarketOrder(order)).toEqual({ error: "Leverage must be a whole number from 1 to 5." });
    const t = Object.assign((key: string) => `zh:${key}`, { locale: "zh-CN" as const });
    expect(validateMarketOrder(order, t)).toEqual({ error: "zh:Leverage must be a whole number from 1 to {max}." });
    expect(validateMarketOrder({ ...order, leverage: 1 })).toHaveProperty("order");
  });
});
