import { describe, expect, it } from "vitest";
import { FIXTURE_POOL, fixtureCheck, fixtureEvents, fixturePool, fixtureStep } from "@/lib/exitWatch/__fixtures__/check";
import { comparableWith, compareChecks } from "@/lib/exitWatch/history";
import type { ExitCheck, LiquidityEventRef, SavedCheck } from "@/lib/exitWatch/types";

/* Two saved checks of one position: what is compared, what is only shown,
   and when a fall in reserves may be called a withdrawal. */

const T1 = "2026-12-08T12:00:00.000Z";
const T2 = "2026-12-08T18:00:00.000Z";
const OTHER_MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const OTHER_POOL = "8sLbNZoA1cfnvMJLPfp98ZLAnFSYCFApfJKMbiXNLwxj";

let ids = 0;
function saved(check: ExitCheck): SavedCheck {
  ids += 1;
  return { id: `saved-${ids}`, chain: "solana", savedAt: check.checkedAt, digest: `digest-${ids}`, check };
}

function quoted(amount: string, amountDecimal: string, percents: number[], outAmount: string, outAmountDecimal: string, shortfallBps: string) {
  const step = fixtureStep(amount, amountDecimal, percents, { shortfallBps });
  step.quote = { ...step.quote!, outAmount, outAmountDecimal };
  return step;
}

function event(kind: "add" | "remove", at: string, n: number): LiquidityEventRef {
  const hash = `${"5".repeat(80)}${n}`.slice(0, 88);
  return {
    id: `solana_${n}`,
    kind,
    at,
    txHash: hash,
    txUrl: `https://solscan.io/tx/${hash}`,
    fromAddress: null,
    baseTokenAddress: null,
    baseTokenAmount: "1000",
    quoteTokenAddress: null,
    quoteTokenAmount: "2",
    volumeUsd: "400",
  };
}

describe("compareChecks", () => {
  it("compares the same exact input amounts, earlier first, with exact changes in proceeds and shortfall", () => {
    const before = saved(fixtureCheck({ checkedAt: T1, steps: [quoted("500000000", "500", [50], "495000000", "495", "100"), quoted("1000000000", "1000", [100], "980000000", "980", "200")] }));
    const after = saved(fixtureCheck({ checkedAt: T2, steps: [quoted("500000000", "500", [50], "494000001", "494.000001", "119.99998"), quoted("1000000000", "1000", [100], "980000000", "980", "200")] }));

    /* Given in either order, the earlier check is `before`. */
    const result = compareChecks(after, before);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { comparison } = result;
    expect(comparison.before).toMatchObject({ id: before.id, checkedAt: T1, sources: { quotes: { provider: "jupiter" }, reference: { provider: "coingecko" } } });
    expect(comparison.after).toMatchObject({ id: after.id, checkedAt: T2 });
    expect(comparison.unmatched).toEqual([]);
    expect(comparison.positionChanged).toBe(false);

    expect(comparison.matched[0]).toMatchObject({
      amount: "500000000",
      before: { outAmount: "495000000", shortfallBps: "100" },
      after: { outAmount: "494000001", shortfallBps: "119.99998" },
      proceedsChange: { amount: "-999999", amountDecimal: "-0.999999", pct: "-0.20202" },
      shortfallChangeBps: "19.99998",
      direction: "worse",
    });
    expect(comparison.matched[1]).toMatchObject({ proceedsChange: { amount: "0", amountDecimal: "0", pct: "0" }, shortfallChangeBps: "0", direction: "unchanged" });
  });

  it("keeps different input sizes apart instead of comparing 50% with 50%", () => {
    const before = saved(fixtureCheck({ checkedAt: T1, steps: [quoted("500000000", "500", [50], "495000000", "495", "100"), quoted("1000000000", "1000", [100], "980000000", "980", "200")] }));
    const resized = fixtureCheck({ checkedAt: T2, steps: [quoted("400000000", "400", [50], "397000000", "397", "75"), quoted("800000000", "800", [100], "790000000", "790", "125")] });
    resized.position = { ...resized.position, amount: "800000000", amountDecimal: "800" };
    const result = compareChecks(before, saved(resized));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.comparison.matched).toEqual([]);
    expect(result.comparison.positionChanged).toBe(true);
    expect(result.comparison.unmatched.map((row) => [row.side, row.amountDecimal, row.percents])).toEqual([
      ["after", "400", [50]],
      ["before", "500", [50]],
      ["after", "800", [100]],
      ["before", "1000", [100]],
    ]);
  });

  it("leaves the change blank when either side did not quote, and keeps its status", () => {
    const before = saved(fixtureCheck({ checkedAt: T1, steps: [quoted("1000000000", "1000", [100], "980000000", "980", "200")] }));
    const after = saved(fixtureCheck({ checkedAt: T2, steps: [fixtureStep("1000000000", "1000", [100], { status: "no_route", quote: null, shortfallBps: null, withinTolerance: null })] }));
    const result = compareChecks(before, after);
    expect(result.ok && result.comparison.matched[0]).toMatchObject({ after: { status: "no_route", outAmount: null }, proceedsChange: null, shortfallChangeBps: null, direction: null });
  });

  it("refuses to pair another mint, another output, or a check with itself", () => {
    const base = saved(fixtureCheck({ checkedAt: T1 }));
    const otherMint = fixtureCheck({ checkedAt: T2 });
    otherMint.position = { ...otherMint.position, mint: OTHER_MINT };
    const otherOutput = fixtureCheck({ checkedAt: T2, output: { mint: OTHER_MINT, symbol: "USDC", decimals: 6 } });
    const otherDecimals = fixtureCheck({ checkedAt: T2, output: { ...fixtureCheck().output, decimals: 9 } });
    expect(compareChecks(base, saved(otherMint))).toEqual({ ok: false, reason: "different_mint" });
    expect(compareChecks(base, saved(otherOutput))).toEqual({ ok: false, reason: "different_output" });
    expect(compareChecks(base, saved(otherDecimals))).toEqual({ ok: false, reason: "different_output" });
    expect(compareChecks(base, base)).toEqual({ ok: false, reason: "same_check" });
    expect(comparableWith(base, [base, saved(otherMint), saved(fixtureCheck({ checkedAt: T2 }))])).toHaveLength(1);
  });
});

describe("pool readings between two checks", () => {
  const poolsAt = (checkedAt: string, reserveUsd: string, events = fixtureEvents()) => ({
    status: "ok" as const,
    pools: [fixturePool({ reserveUsd })],
    fetchedAt: checkedAt,
    error: null,
    events: [events],
  });

  it("compares reserves only for the same pool address, and lists pools in one check only", () => {
    const before = fixtureCheck({ checkedAt: T1, pools: { ...poolsAt(T1, "800000"), pools: [fixturePool({ reserveUsd: "800000" }), fixturePool({ address: OTHER_POOL, reserveUsd: "50000" })] } });
    const after = fixtureCheck({ checkedAt: T2, pools: poolsAt(T2, "600000.5") });
    const result = compareChecks(saved(before), saved(after));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.comparison.pools).toHaveLength(1);
    expect(result.comparison.pools[0]).toMatchObject({ address: FIXTURE_POOL, beforeReserveUsd: "800000", afterReserveUsd: "600000.5", changeUsd: "-199999.5", changePct: "-24.9999375", reading: "declined" });
    expect(result.comparison.poolsOnlyBefore).toEqual([OTHER_POOL]);
    expect(result.comparison.poolsOnlyAfter).toEqual([]);
  });

  it("is an observation when no remove is recorded between the checks", () => {
    /* An add in the window, and a remove from before the earlier check: neither is a withdrawal between the two. */
    const after = fixtureCheck({ checkedAt: T2, pools: poolsAt(T2, "600000", fixtureEvents({ status: "ok", events: [event("add", "2026-12-08T15:00:00.000Z", 1), event("remove", "2026-12-08T11:00:00.000Z", 2)] })) });
    const result = compareChecks(saved(fixtureCheck({ checkedAt: T1, pools: poolsAt(T1, "800000") })), saved(after));
    const pool = result.ok ? result.comparison.pools[0] : null;
    expect(pool).toMatchObject({ reading: "declined", coverage: "complete", removals: [] });
    expect(pool?.events.map((entry) => entry.kind)).toEqual(["add"]);
  });

  it("carries a recorded remove inside the window, which is what allows the word withdrawal", () => {
    const removal = event("remove", "2026-12-08T16:30:00.000Z", 3);
    const after = fixtureCheck({ checkedAt: T2, pools: poolsAt(T2, "600000", fixtureEvents({ status: "ok", events: [removal, event("remove", "2026-12-08T18:00:01.000Z", 4)] })) });
    const result = compareChecks(saved(fixtureCheck({ checkedAt: T1, pools: poolsAt(T1, "800000") })), saved(after));
    expect(result.ok && result.comparison.pools[0]?.removals).toEqual([removal]);
  });

  it("says how much of the window the recorded events cover", () => {
    const before = saved(fixtureCheck({ checkedAt: T1, pools: poolsAt(T1, "800000") }));
    const coverage = (events: ReturnType<typeof fixtureEvents>) => {
      const result = compareChecks(before, saved(fixtureCheck({ checkedAt: T2, pools: poolsAt(T2, "600000", events) })));
      return result.ok ? result.comparison.pools[0]?.coverage : null;
    };
    /* One page that does not reach back to the earlier check, with more held: partial. */
    expect(coverage(fixtureEvents({ status: "ok", more: true, events: [event("add", "2026-12-08T17:00:00.000Z", 5)] }))).toBe("partial");
    /* A page that reaches past the earlier check: complete, even with more held. */
    expect(coverage(fixtureEvents({ status: "ok", more: true, events: [event("add", "2026-12-08T17:00:00.000Z", 6), event("add", "2026-12-08T09:00:00.000Z", 7)] }))).toBe("complete");
    expect(coverage(fixtureEvents({ status: "empty" }))).toBe("complete");
    /* Not read on this plan, or not a recorded DEX: nothing to go on. */
    expect(coverage(fixtureEvents({ status: "plan" }))).toBe("none");
    const unread = compareChecks(before, saved(fixtureCheck({ checkedAt: T2, pools: { ...poolsAt(T2, "600000"), events: [] } })));
    expect(unread.ok && unread.comparison.pools[0]).toMatchObject({ coverage: "none", eventsStatus: null });
  });

  it("does not read a pool with no reported reserve as a decline", () => {
    const result = compareChecks(saved(fixtureCheck({ checkedAt: T1, pools: poolsAt(T1, "800000") })), saved(fixtureCheck({ checkedAt: T2, pools: { ...poolsAt(T2, "1"), pools: [fixturePool({ reserveUsd: null })] } })));
    expect(result.ok && result.comparison.pools[0]).toMatchObject({ reading: "unreported", changeUsd: null, changePct: null });
  });
});
