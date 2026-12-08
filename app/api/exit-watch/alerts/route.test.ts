import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "@/lib/test/supabase-fake";

/* Exit Watch alert rules through their routes: the real store and the real
   request checks against a fake database, with the wallet's balance a
   fixture. Who may make, see, pause, resize and remove a rule, and that
   another account's rule is answered as one that does not exist. */

const state = vi.hoisted(() => ({
  db: null as unknown as import("@/lib/test/supabase-fake").FakeSupabase,
  user: null as null | { privyDid: string; userId: string | null; solanaAddress: string | null },
  /** What one swap could spend, by wallet then mint ("SOL" for native). */
  balances: {} as Record<string, Record<string, string>>,
}));

const MINT = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const WSOL = "So11111111111111111111111111111111111111112";

vi.mock("@/lib/supabase/server", () => ({ serviceClient: () => state.db }));
vi.mock("@/lib/auth/session", async () => {
  const { NextResponse } = await import("next/server");
  return {
    getSessionUser: async () => state.user,
    profileUnavailable: () => NextResponse.json({ error: "unavailable", unconfigured: true }, { status: 503 }),
  };
});
vi.mock("@/lib/personalized/session", () => ({ rateLimited: () => false }));
vi.mock("@/lib/notifications/deliver", () => ({ recipientFor: async () => ({ userId: "x", solanaAddress: null, chatId: 42, hasApp: true, devices: [{ disabled_at: null }] }) }));
vi.mock("@/lib/notifications/preferences", () => ({ notificationPreferences: async () => ({ exitWatchAlerts: false }) }));
vi.mock("@/lib/exitWatch/check", () => ({
  USDC_MINT: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  WSOL_MINT: "So11111111111111111111111111111111111111112",
  mintDecimals: async () => 6,
  /* The holding, read from the wallet the caller names — which the routes take from the session. */
  holdingPosition: async (owner: string, mint: string) => {
    const amount = state.balances[owner]?.[mint];
    if (amount === undefined) return { code: "not_held", message: "This wallet holds none of that token." };
    const native = mint === "SOL";
    return {
      kind: "holding",
      sampleId: null,
      mint: native ? "So11111111111111111111111111111111111111112" : mint,
      native,
      symbol: native ? "SOL" : "WIF",
      name: null,
      verified: true,
      decimals: native ? 9 : 6,
      amount,
      amountDecimal: amount,
      heldAmount: null,
      reservedAmount: null,
      illustrative: false,
      balanceReadAt: "2026-12-08T12:00:00.000Z",
    };
  },
}));

import { DELETE, PATCH } from "@/app/api/exit-watch/alerts/[id]/route";
import { GET, POST } from "@/app/api/exit-watch/alerts/route";
import { GET as NOTICES } from "@/app/api/exit-watch/notices/route";
import { MAX_WATCH_RULES } from "@/lib/exitWatch/watch";

const WALLET_A = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const WALLET_B = "4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T";
const A = { privyDid: "did:privy:a", userId: "user-a", solanaAddress: WALLET_A };
const B = { privyDid: "did:privy:b", userId: "user-b", solanaAddress: WALLET_B };

const create = (body: unknown) => POST(new Request("http://localhost/api/exit-watch/alerts", { method: "POST", body: JSON.stringify(body) }));
const list = (query = "") => GET(new Request(`http://localhost/api/exit-watch/alerts${query}`));
const change = (id: string, body: unknown) => PATCH(new Request(`http://localhost/api/exit-watch/alerts/${id}`, { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });
const remove = (id: string) => DELETE(new Request(`http://localhost/api/exit-watch/alerts/${id}`, { method: "DELETE" }), { params: Promise.resolve({ id }) });

async function made(body: Record<string, unknown> = { mint: MINT, amount: "250000000", maxShortfallBps: 150 }): Promise<{ id: string } & Record<string, unknown>> {
  const response = await create(body);
  expect(response.status).toBe(201);
  return ((await response.json()) as { rule: { id: string } & Record<string, unknown> }).rule;
}

beforeEach(() => {
  state.db = new FakeSupabase();
  state.user = A;
  state.balances = { [WALLET_A]: { [MINT]: "1000000000", SOL: "2000000000" }, [WALLET_B]: { [MINT]: "1000000000" } };
});

describe("making a rule", () => {
  it("needs a signed-in account with a wallet", async () => {
    state.user = null;
    expect((await create({ mint: MINT, amount: "1", maxShortfallBps: 100 })).status).toBe(401);
    expect((await list()).status).toBe(401);
    state.user = { ...A, solanaAddress: null };
    expect((await create({ mint: MINT, amount: "1", maxShortfallBps: 100 })).status).toBe(400);
    expect(state.db.rows("exit_watch_rules")).toHaveLength(0);
  });

  it("watches an exact size of the session wallet's own holding, due at once", async () => {
    const rule = await made();
    expect(rule).toMatchObject({ owner: WALLET_A, mint: MINT, amount: "250000000", maxShortfallBps: 150, status: "active", state: "pending", armed: true, outputMint: USDC, route: `/exit-watch?mint=${MINT}&run=1` });
    expect(state.db.rows("exit_watch_rules")[0]).toMatchObject({ user_id: "user-a", owner: WALLET_A, balance: "1000000000", revision: 0 });

    /* Native SOL is stored as wrapped SOL's mint and opens as ?mint=SOL. */
    const sol = await made({ mint: "SOL", amount: "1000000000", maxShortfallBps: 200 });
    expect(sol).toMatchObject({ mint: WSOL, native: true, route: "/exit-watch?mint=SOL&run=1" });
  });

  it("refuses a size the wallet cannot sell now, a token it does not hold, USDC, and a size watched twice", async () => {
    const above = await create({ mint: MINT, amount: "1000000001", maxShortfallBps: 150 });
    expect(above.status).toBe(400);
    expect(await above.json()).toMatchObject({ code: "above_balance", available: "1000000000" });
    expect((await create({ mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", amount: "1", maxShortfallBps: 150 })).status).toBe(404);
    expect((await create({ mint: USDC, amount: "1", maxShortfallBps: 150 })).status).toBe(400);
    await made();
    const twice = await create({ mint: MINT, amount: "250000000", maxShortfallBps: 90 });
    expect(twice.status).toBe(409);
    expect(await twice.json()).toMatchObject({ code: "duplicate", rule: { amount: "250000000", maxShortfallBps: 150 } });
    expect(state.db.rows("exit_watch_rules")).toHaveLength(1);
  });

  it("caps how many sizes one account watches", async () => {
    for (let index = 0; index < MAX_WATCH_RULES; index += 1) await made({ mint: MINT, amount: String(index + 1), maxShortfallBps: 100 });
    const full = await create({ mint: MINT, amount: "999", maxShortfallBps: 100 });
    expect(full.status).toBe(409);
    expect(await full.json()).toMatchObject({ code: "full" });
  });

  it("says where a crossing would go: the bell and the app's inbox always, Telegram and push only with Exit Watch alerts on", async () => {
    await made();
    const body = (await (await list(`?mint=${MINT}`)).json()) as Record<string, unknown>;
    expect(body.delivery).toEqual({ bell: true, inbox: true, telegram: false, push: false, exitWatchAlerts: false, telegramLinked: true });
  });
});

describe("one account's rules", () => {
  it("are invisible and untouchable to another account", async () => {
    const rule = await made();
    state.user = B;
    expect(((await (await list()).json()) as { rules: unknown[] }).rules).toEqual([]);
    for (const response of [await change(rule.id, { action: "pause" }), await change(rule.id, { action: "resize", amount: "1" }), await remove(rule.id)]) {
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ code: "not_found" });
    }
    expect(state.db.rows("exit_watch_rules")[0]).toMatchObject({ status: "active", amount: "250000000", revision: 0 });
  });

  it("pause, resume from a fresh baseline, and are removed by their owner", async () => {
    const rule = await made();
    Object.assign(state.db.rows("exit_watch_rules")[0] as Record<string, unknown>, { state: "over", armed: false, shortfall_bps: "160", valid_at: "2026-12-08T11:00:00.000Z" });

    const paused = await change(rule.id, { action: "pause" });
    expect(paused.status).toBe(200);
    expect(await paused.json()).toMatchObject({ rule: { status: "paused", state: "over" } });
    /* Pausing twice changes nothing. */
    expect((await change(rule.id, { action: "pause" })).status).toBe(200);
    expect(state.db.rows("exit_watch_rules")[0]).toMatchObject({ revision: 1 });

    const resumed = await change(rule.id, { action: "resume" });
    expect(await resumed.json()).toMatchObject({ rule: { status: "active", state: "pending", armed: true, shortfallBps: null, validAt: null } });

    expect((await remove(rule.id)).status).toBe(200);
    expect((await remove(rule.id)).status).toBe(404);
    expect(state.db.rows("exit_watch_rules")).toHaveLength(0);
  });

  it("resize to what the rule's own wallet holds now, and only from that wallet's session", async () => {
    const rule = await made();
    Object.assign(state.db.rows("exit_watch_rules")[0] as Record<string, unknown>, { balance: "100000000", balance_short: true, state: "within" });

    state.balances[WALLET_A] = { [MINT]: "100000000" };
    const above = await change(rule.id, { action: "resize", amount: "250000000" });
    expect(above.status).toBe(400);
    expect(await above.json()).toMatchObject({ code: "above_balance", available: "100000000" });

    state.user = { ...A, solanaAddress: WALLET_B };
    expect((await change(rule.id, { action: "resize", amount: "100000000" })).status).toBe(403);

    state.user = A;
    const fixed = await change(rule.id, { action: "resize", amount: "100000000" });
    expect(fixed.status).toBe(200);
    expect(await fixed.json()).toMatchObject({ rule: { amount: "100000000", balanceShort: false, balance: "100000000", state: "pending", armed: true } });
  });

  it("refuses an id that is not a rule id, and a change it does not know", async () => {
    expect((await change("not-a-uuid", { action: "pause" })).status).toBe(404);
    const rule = await made();
    expect((await change(rule.id, { action: "sell" })).status).toBe(400);
  });
});

describe("notices", () => {
  it("are listed for their own account only", async () => {
    state.db.seed("exit_watch_notices", [
      { id: "n-a", user_id: "user-a", rule_id: null, crossing: 1, mint: MINT, native: false, symbol: "WIF", verified: true, input_decimals: 6, output_decimals: 6, amount: "1", max_shortfall_bps: 100, state: "over", shortfall_bps: "150", previous_shortfall_bps: "50", previous_valid_at: null, evidence: {}, route: `/exit-watch?mint=${MINT}&run=1`, observed_at: "2026-12-08T12:00:00.000Z", created_at: "2026-12-08T12:00:01.000Z" },
      { id: "n-b", user_id: "user-b", rule_id: null, crossing: 1, mint: MINT, native: false, symbol: "WIF", verified: true, input_decimals: 6, output_decimals: 6, amount: "1", max_shortfall_bps: 100, state: "over", shortfall_bps: "150", previous_shortfall_bps: "50", previous_valid_at: null, evidence: {}, route: `/exit-watch?mint=${MINT}&run=1`, observed_at: "2026-12-08T12:00:00.000Z", created_at: "2026-12-08T12:00:01.000Z" },
    ]);
    const body = (await (await NOTICES(new Request("http://localhost/api/exit-watch/notices"))).json()) as { notices: { id: string; route: string }[] };
    expect(body.notices.map((notice) => notice.id)).toEqual(["n-a"]);
    expect(body.notices[0]?.route).toBe(`/exit-watch?mint=${MINT}&run=1`);
    state.user = null;
    expect((await NOTICES(new Request("http://localhost/api/exit-watch/notices"))).status).toBe(401);
  });
});
