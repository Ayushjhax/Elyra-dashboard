import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "@/lib/test/supabase-fake";

/* "Review swap" on a check's row, end to end on the server: the real seal,
   the real selection store, a fake database and a fixture wallet. Only the
   account's own sealed check, only a holding, only a quoted row, and only a
   size the wallet can still sell becomes a selection. */

const state = vi.hoisted(() => {
  process.env.CREDENTIALS_ENC_KEY = "ab".repeat(32);
  return {
    db: null as unknown as FakeSupabase,
    user: null as null | { privyDid: string; userId: string | null; solanaAddress: string | null },
    position: null as unknown,
    positionCalls: [] as Array<[string, string]>,
  };
});

vi.mock("@/lib/supabase/server", () => ({ serviceClient: () => state.db }));
vi.mock("@/lib/auth/session", async () => {
  const { NextResponse } = await import("next/server");
  return {
    getSessionUser: async () => state.user,
    profileUnavailable: () => NextResponse.json({ error: "unavailable", unconfigured: true }, { status: 503 }),
  };
});
vi.mock("@/lib/personalized/session", () => ({ rateLimited: () => false }));
vi.mock("@/lib/exitWatch/check", () => ({
  USDC_MINT: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  WSOL_MINT: "So11111111111111111111111111111111111111112",
  mintDecimals: async () => 6,
  holdingPosition: async (owner: string, mint: string) => {
    state.positionCalls.push([owner, mint]);
    if (state.position instanceof Error) throw state.position;
    return state.position;
  },
  readReference: async () => {
    throw new Error("not read when a selection is made");
  },
  liveDeps: {},
}));

import { POST } from "@/app/api/exit-watch/sales/route";
import { FIXTURE_MINT } from "@/lib/exitWatch/__fixtures__/check";
import { holding, holdingCheck, OTHER_WALLET, WALLET } from "@/lib/exitWatch/__fixtures__/sale";
import { checkDigest, SEAL_TTL_MS, sealCheck } from "@/lib/exitWatch/seal";
import type { ExitCheck } from "@/lib/exitWatch/types";

const A = { privyDid: "did:privy:a", userId: "user-a", solanaAddress: WALLET };

const review = (body: unknown) => POST(new Request("http://localhost/api/exit-watch/sales", { method: "POST", body: JSON.stringify(body) }));

function sealed(check: ExitCheck, userId = "user-a") {
  return { check: { ...check, seal: sealCheck(userId, check) }, seal: sealCheck(userId, check) };
}

beforeEach(() => {
  state.db = new FakeSupabase();
  state.user = A;
  state.position = holding("1000000000");
  state.positionCalls = [];
});

describe("POST /api/exit-watch/sales", () => {
  it("needs a signed-in account with a profile and a Solana wallet", async () => {
    const body = { ...sealed(holdingCheck()), amount: "250000000" };
    state.user = null;
    expect((await review(body)).status).toBe(401);
    state.user = { ...A, userId: null };
    expect((await review(body)).status).toBe(503);
    state.user = { ...A, solanaAddress: null };
    expect((await review(body)).status).toBe(400);
    expect(state.db.rows("exit_watch_selections")).toHaveLength(0);
  });

  it("records the server's own check row for the session's wallet, with the balance read again", async () => {
    const check = holdingCheck();
    const response = await review({ ...sealed(check), amount: "250000000" });
    expect(response.status).toBe(201);
    const { selection } = await response.json();
    expect(selection).toMatchObject({
      mint: FIXTURE_MINT,
      amount: "250000000",
      amountDecimal: "250",
      percents: [25],
      balance: "1000000000",
      shortfallBps: "152.4",
      withinTolerance: false,
      swap: { from: "WIF", to: "USDC", amount: "250" },
    });
    expect(selection.indicative).toMatchObject({ outAmount: "246190000", requestId: "req-250000000" });
    expect(Date.parse(selection.expiresAt) - Date.parse(check.checkedAt)).toBe(SEAL_TTL_MS);
    expect(state.positionCalls).toEqual([[WALLET, FIXTURE_MINT]]);

    const [row] = state.db.rows("exit_watch_selections");
    expect(row).toMatchObject({ user_id: "user-a", owner: WALLET, check_digest: checkDigest(check), amount: "250000000", reference: { status: "fresh" } });
  });

  it("names native SOL as SOL and an unlisted token by its mint, for the swap dialog", async () => {
    const native = holdingCheck();
    native.position = { ...native.position, mint: "So11111111111111111111111111111111111111112", native: true, symbol: "SOL", decimals: 6 };
    state.position = holding("1000000000", { mint: "So11111111111111111111111111111111111111112", native: true });
    const sol = await (await review({ ...sealed(native), amount: "250000000" })).json();
    expect(sol.selection.swap.from).toBe("SOL");
    expect(state.positionCalls.at(-1)).toEqual([WALLET, "SOL"]);

    const unlisted = holdingCheck();
    const mint = "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh";
    unlisted.position = { ...unlisted.position, mint, symbol: null, verified: false };
    const other = await (await review({ ...sealed(unlisted), amount: "250000000" })).json();
    expect(other.selection.swap.from).toBe(mint);
  });

  it("keeps a sample read-only", async () => {
    const sample = holdingCheck();
    sample.position = { ...sample.position, kind: "sample", sampleId: "wif", illustrative: true };
    const response = await review({ ...sealed(sample), amount: "250000000" });
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe("sample");
    expect(state.positionCalls).toHaveLength(0);
    expect(state.db.rows("exit_watch_selections")).toHaveLength(0);
  });

  it("refuses another account's seal and a check whose figures were changed", async () => {
    const check = holdingCheck();
    expect((await review({ ...sealed(check, "user-b"), amount: "250000000" })).status).toBe(403);
    const { seal } = sealed(check);
    const edited = { ...check, steps: check.steps.map((step) => (step.quote === null ? step : { ...step, quote: { ...step.quote, outAmount: "999999999" } })) };
    const response = await review({ check: edited, seal, amount: "250000000" });
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe("invalid_seal");
    expect(state.db.rows("exit_watch_selections")).toHaveLength(0);
  });

  it("refuses a check over 30 minutes old", async () => {
    const check = holdingCheck({ checkedAt: new Date(Date.now() - SEAL_TTL_MS - 1_000).toISOString() });
    const response = await review({ ...sealed(check), amount: "250000000" });
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("stale_check");
  });

  it("refuses a row Jupiter did not quote, or a size the check never tested", async () => {
    for (const amount of ["500000000", "300000000"]) {
      const response = await review({ ...sealed(holdingCheck()), amount });
      expect(response.status).toBe(400);
      expect((await response.json()).code).toBe("not_saleable");
    }
    expect((await review({ ...sealed(holdingCheck()), amount: "25.5" })).status).toBe(400);
    expect(state.db.rows("exit_watch_selections")).toHaveLength(0);
  });

  it("refuses when the wallet's balance changed below the size, and says what it can sell", async () => {
    state.position = holding("200000000");
    const short = await review({ ...sealed(holdingCheck()), amount: "250000000" });
    expect(short.status).toBe(409);
    expect(await short.json()).toMatchObject({ code: "balance_changed", available: "200000000" });

    state.position = { code: "not_held", message: "This wallet holds none of that token." };
    const gone = await review({ ...sealed(holdingCheck()), amount: "250000000" });
    expect(await gone.json()).toMatchObject({ code: "balance_changed", available: "0" });

    state.position = new Error("rpc timeout");
    const unread = await review({ ...sealed(holdingCheck()), amount: "250000000" });
    expect(unread.status).toBe(503);
    expect((await unread.json()).code).toBe("balance_unavailable");
    expect(state.db.rows("exit_watch_selections")).toHaveLength(0);
  });

  it("records the session's wallet as the owner, whoever's check it was", async () => {
    state.user = { ...A, solanaAddress: OTHER_WALLET };
    await review({ ...sealed(holdingCheck()), amount: "250000000" });
    expect(state.positionCalls).toEqual([[OTHER_WALLET, FIXTURE_MINT]]);
    expect(state.db.rows("exit_watch_selections")[0]?.owner).toBe(OTHER_WALLET);
  });
});
