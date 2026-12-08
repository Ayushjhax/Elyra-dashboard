import { describe, expect, it } from "vitest";
import { FIXTURE_MINT, fixtureCheck, fixtureStep } from "@/lib/exitWatch/__fixtures__/check";
import type { ExitReference, ExitStep } from "@/lib/exitWatch/types";
import {
  decideWatch,
  noticeMessage,
  parseLimit,
  parseWatchPatch,
  parseWatchRequest,
  QUOTE_FRESH_MS,
  readingOf,
  rearms,
  watchLabel,
  watchRoute,
  type WatchNotice,
  type WatchReading,
} from "@/lib/exitWatch/watch";

/* What one re-quote of a watched size means, and when it becomes a notice.
   Fixtures only: the reading is judged on the engine's own step and the
   CoinGecko reference it was measured against. */

const NOW = Date.parse("2026-12-08T12:00:30.000Z");
const CHECKED = "2026-12-08T12:00:30.000Z";

function reference(over: Partial<ExitReference> = {}): ExitReference {
  return { ...fixtureCheck().reference, ...over };
}

const read = (step: ExitStep, ref: ExitReference = reference()) => readingOf({ step, reference: ref, checkedAt: CHECKED, now: NOW });

function valid(state: "within" | "over" | "no_route", shortfallBps: string | null): Extract<WatchReading, { valid: true }> {
  const reading = read(
    state === "no_route"
      ? fixtureStep("1000000000", "1000", [100], { status: "no_route", quote: null, quotedUsd: null, differenceUsd: null, shortfallBps: null, withinTolerance: null, error: { code: "no_route", message: "No route." } })
      : fixtureStep("1000000000", "1000", [100], { shortfallBps, withinTolerance: state === "within" }),
  );
  if (!reading.valid) throw new Error("expected a valid reading");
  return reading;
}

describe("readingOf", () => {
  it("is valid on a fresh price and a fresh quote, decided by the engine's exact comparison", () => {
    const within = read(fixtureStep("1000000000", "1000", [100], { shortfallBps: "100", withinTolerance: true }));
    expect(within).toMatchObject({ valid: true, state: "within", shortfallBps: "100" });
    const over = read(fixtureStep("1000000000", "1000", [100], { shortfallBps: "100.00000001", withinTolerance: false }));
    expect(over).toMatchObject({ valid: true, state: "over", shortfallBps: "100.00000001" });
    /* The evidence names every source and time the decision rests on. */
    expect(within.valid && within.evidence).toMatchObject({
      checkedAt: CHECKED,
      token: { basis: expect.any(String), priceUsd: expect.any(String), observedAt: expect.any(String) },
      usdc: { priceUsd: expect.any(String) },
      quote: { outAmount: "990000", quotedAt: "2026-12-08T12:00:00.000Z", requestId: "req-1000000000" },
      shortfallBps: "100",
    });
  });

  it("treats Jupiter's definite no route as a valid reading of its own", () => {
    const reading = valid("no_route", null);
    expect(reading).toMatchObject({ valid: true, state: "no_route", shortfallBps: null, evidence: { quote: null, noRoute: "No route." } });
  });

  it("keeps stale, missing and failed prices apart, and none of them is valid", () => {
    const step = fixtureStep("1000000000", "1000", [100]);
    expect(read(step, reference({ status: "stale" }))).toMatchObject({ valid: false, outcome: "stale_reference" });
    expect(read(step, reference({ status: "missing", token: null }))).toMatchObject({ valid: false, outcome: "no_reference" });
    expect(read(step, reference({ status: "error", error: { code: "upstream", message: "CoinGecko could not be reached." } }))).toEqual({
      valid: false,
      outcome: "reference_error",
      detail: "CoinGecko could not be reached.",
    });
  });

  it("keeps a rate limit, a failed quote and an old quote apart, and none of them is valid", () => {
    expect(read(fixtureStep("1", "0.000001", [100], { status: "rate_limited", quote: null, error: { code: "rate_limited", message: "Slow down." } }))).toMatchObject({ valid: false, outcome: "rate_limited" });
    expect(read(fixtureStep("1", "0.000001", [100], { status: "error", quote: null, error: { code: "timeout", message: "Jupiter timed out." } }))).toEqual({
      valid: false,
      outcome: "quote_error",
      detail: "Jupiter timed out.",
    });
    const old = new Date(NOW - QUOTE_FRESH_MS - 1).toISOString();
    const base = fixtureStep("1", "0.000001", [100]);
    expect(read({ ...base, quote: { ...(base.quote as NonNullable<ExitStep["quote"]>), quotedAt: old } })).toMatchObject({ valid: false, outcome: "stale_quote" });
  });
});

describe("decideWatch", () => {
  const LIMIT = 100;

  it("fires once on a crossing from within to over, and disarms", () => {
    expect(decideWatch({ state: "within", armed: true }, valid("over", "150"), LIMIT)).toEqual({ state: "over", armed: false, fire: true });
    expect(decideWatch({ state: "within", armed: true }, valid("no_route", null), LIMIT)).toEqual({ state: "no_route", armed: false, fire: true });
  });

  it("only sets the baseline on the first valid reading, even over the limit", () => {
    expect(decideWatch({ state: "pending", armed: true }, valid("over", "150"), LIMIT)).toEqual({ state: "over", armed: true, fire: false });
    expect(decideWatch({ state: "pending", armed: true }, valid("within", "20"), LIMIT)).toEqual({ state: "within", armed: true, fire: false });
  });

  it("does not fire while over, or while disarmed", () => {
    expect(decideWatch({ state: "over", armed: true }, valid("over", "160"), LIMIT).fire).toBe(false);
    expect(decideWatch({ state: "within", armed: false }, valid("over", "160"), LIMIT)).toEqual({ state: "over", armed: false, fire: false });
  });

  it("re-arms only at or under 90% of the limit, so a size on the line does not alert every check", () => {
    expect(decideWatch({ state: "over", armed: false }, valid("within", "95"), LIMIT)).toEqual({ state: "within", armed: false, fire: false });
    expect(decideWatch({ state: "over", armed: false }, valid("within", "90"), LIMIT)).toEqual({ state: "within", armed: true, fire: false });
    expect(decideWatch({ state: "over", armed: false }, valid("within", "-4"), LIMIT)).toEqual({ state: "within", armed: true, fire: false });
  });

  it("compares the re-arm line exactly", () => {
    expect(rearms("90", 100)).toBe(true);
    expect(rearms("90.00000001", 100)).toBe(false);
    expect(rearms("4.5", 5)).toBe(true);
    expect(rearms("4.50000001", 5)).toBe(false);
    expect(rearms(null, 100)).toBe(false);
  });
});

describe("requests", () => {
  it("takes a mint or SOL, base units as a string, and a whole-bps limit", () => {
    expect(parseWatchRequest({ mint: FIXTURE_MINT, amount: "250000000", maxShortfallBps: 150 })).toEqual({ mint: FIXTURE_MINT, amount: "250000000", maxShortfallBps: 150 });
    expect(parseWatchRequest({ mint: "SOL", amount: "1", maxShortfallBps: "5000" })).toEqual({ mint: "SOL", amount: "1", maxShortfallBps: 5000 });
    expect(parseWatchRequest({ mint: "not a mint", amount: "1", maxShortfallBps: 1 })).toMatchObject({ code: "invalid_mint" });
    for (const amount of ["0", "01", "1.5", 100, "-1", "1e9"]) expect(parseWatchRequest({ mint: "SOL", amount, maxShortfallBps: 1 })).toMatchObject({ code: "invalid_amount" });
    for (const limit of [0, 5001, 1.5, "12.5", null]) expect(parseLimit(limit)).toBeNull();
  });

  it("knows the four changes a rule takes", () => {
    expect(parseWatchPatch({ action: "pause" })).toEqual({ action: "pause" });
    expect(parseWatchPatch({ action: "resume" })).toEqual({ action: "resume" });
    expect(parseWatchPatch({ action: "resize", amount: "5" })).toEqual({ action: "resize", amount: "5" });
    expect(parseWatchPatch({ action: "limit", maxShortfallBps: 80 })).toEqual({ action: "limit", maxShortfallBps: 80 });
    expect(parseWatchPatch({ action: "trade" })).toMatchObject({ code: "invalid_action" });
  });
});

describe("the notice", () => {
  const notice: Omit<WatchNotice, "id" | "createdAt"> = {
    ruleId: "rule-1",
    crossing: 1,
    mint: FIXTURE_MINT,
    native: false,
    symbol: "WIF",
    verified: true,
    decimals: 6,
    outputDecimals: 6,
    amount: "1000000000",
    maxShortfallBps: 100,
    state: "over",
    shortfallBps: "150",
    previousShortfallBps: "40",
    previousValidAt: "2026-12-08T11:45:00.000Z",
    evidence: valid("over", "150").evidence,
    observedAt: CHECKED,
    route: watchRoute({ mint: FIXTURE_MINT, native: false }),
  };

  it("opens the matching position on the website", () => {
    expect(watchRoute({ mint: FIXTURE_MINT, native: false })).toBe(`/exit-watch?mint=${FIXTURE_MINT}&run=1`);
    expect(watchRoute({ mint: "So11111111111111111111111111111111111111112", native: true })).toBe("/exit-watch?mint=SOL&run=1");
  });

  it("says the size, the shortfall, the limit, the sources and their times, and links the position", () => {
    const { title, lines } = noticeMessage(notice, "https://getelyra.xyz");
    expect(title).toBe("Exit Watch · WIF: past your 100.0 bps limit");
    expect(lines.join("\n")).toContain("Selling 1,000 WIF would get about 0.99 USDC, 150.0 bps under CoinGecko's price.");
    expect(lines.join("\n")).toContain("It was 40.0 bps at 2026-12-08 11:45:00 UTC.");
    expect(lines.join("\n")).toContain("Jupiter quote at 2026-12-08 12:00:00 UTC");
    expect(lines.join("\n")).toContain("Nothing was traded.");
    expect(lines.join("\n")).toContain("back at or under 90.0 bps");
    expect(lines.at(-1)).toBe(`Open the position: https://getelyra.xyz/exit-watch?mint=${FIXTURE_MINT}&run=1`);
  });

  it("names an unverified token by its address, never a claimed symbol", () => {
    expect(watchLabel({ mint: FIXTURE_MINT, native: false, symbol: "WIF", verified: false })).toBe("EKpQ…zcjm");
    expect(noticeMessage({ ...notice, verified: false }, "https://getelyra.xyz").title).toContain("EKpQ…zcjm");
  });
});
