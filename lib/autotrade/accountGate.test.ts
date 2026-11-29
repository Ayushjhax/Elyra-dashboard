import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "@/lib/test/supabase-fake";

/* ---------------------------------------------------------------------------
   The hand-order gate (`accountGate`): the account's own limits, each a
   refusal when it is reached — and each a refusal when it cannot be read.
   An unread pause switch is not an unpaused account, and an unread day is
   not a day without losses.
--------------------------------------------------------------------------- */

const state = vi.hoisted(() => ({
  db: null as unknown as FakeSupabase,
  liveRefusal: null as string | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ serviceClient: () => state.db }));
vi.mock("@/lib/autotrade/liveGate", () => ({ liveRefusal: async () => state.liveRefusal }));
vi.mock("@/lib/paper/store", () => ({ paperGate: async () => null }));

import { accountGate } from "@/lib/autotrade/accountGate";
import { listPositionsWithOpen, readSettings } from "@/lib/autotrade/store";

const USER = "user-1";

const failSelect = (table: string, columns: string, error?: { message: string; code?: string }) => state.db.failRead(table, columns, error);

const today = () => new Date().toISOString();

beforeEach(() => {
  state.db = new FakeSupabase();
  state.liveRefusal = null;
});

describe("accountGate", () => {
  it("passes an account inside every limit", async () => {
    expect(await accountGate(USER, "BTC", "paper", "trades", 50)).toEqual({ ok: true });
  });

  it("refuses while automation is paused", async () => {
    state.db.seed("trading_settings", [{ user_id: USER, paused: true, daily_loss_limit_usd: 100, max_open_positions: 3 }]);
    const gate = await accountGate(USER, "BTC", "paper", "trades");
    expect(gate).toMatchObject({ ok: false, status: 400, error: expect.stringMatching(/paused/) });
  });

  it("refuses once today's losses reach the limit", async () => {
    state.db.seed("trading_positions", [{ id: "p1", user_id: USER, status: "closed", coin: "BTC", mode: "paper", closed_at: today(), realised_pnl_usd: -120 }]);
    const gate = await accountGate(USER, "BTC", "paper", "trades");
    expect(gate).toMatchObject({ ok: false, status: 400, error: expect.stringMatching(/loss limit/) });
  });

  it("refuses when today's results cannot be read, rather than counting them as no loss", async () => {
    failSelect("trading_positions", "realised_pnl_usd");
    const gate = await accountGate(USER, "BTC", "paper", "trades");
    expect(gate).toMatchObject({ ok: false, status: 503, error: expect.stringMatching(/loss limit cannot be checked/) });
  });

  it("refuses when the settings cannot be read, rather than taking the unpaused defaults", async () => {
    state.db.seed("trading_settings", [{ user_id: USER, paused: true, daily_loss_limit_usd: 100, max_open_positions: 3 }]);
    failSelect("trading_settings", "*");
    const gate = await accountGate(USER, "BTC", "paper", "trades");
    expect(gate).toMatchObject({ ok: false, status: 503 });
  });

  it("refuses past the most positions and orders open at once", async () => {
    state.db.seed("trading_settings", [{ user_id: USER, paused: false, daily_loss_limit_usd: 100, max_open_positions: 1 }]);
    state.db.seed("trading_orders", [{ id: "o1", user_id: USER, status: "open", coin: "ETH", mode: "paper" }]);
    const gate = await accountGate(USER, "BTC", "paper", "orders");
    expect(gate).toMatchObject({ ok: false, status: 400, error: expect.stringMatching(/most allowed/) });
  });

  it("refuses a second live position on a coin Elyra already trades live", async () => {
    state.db.seed("trading_positions", [{ id: "p1", user_id: USER, status: "open", coin: "BTC", mode: "live" }]);
    const gate = await accountGate(USER, "BTC", "live", "trades");
    expect(gate).toMatchObject({ ok: false, status: 400, error: expect.stringMatching(/one position per coin/) });
    expect(await accountGate(USER, "ETH", "live", "trades")).toEqual({ ok: true });
  });

  it("holds live to the live switch and the key", async () => {
    state.liveRefusal = "Live trading is switched off on this server.";
    expect(await accountGate(USER, "BTC", "live", "trades")).toMatchObject({ ok: false, error: state.liveRefusal });
  });
});

describe("readSettings", () => {
  it("answers the defaults when nothing was saved", async () => {
    expect(await readSettings(USER)).toEqual({ paused: false, dailyLossLimitUsd: 100, maxOpenPositions: 3 });
  });

  it("answers the defaults before migration 0018, when the table does not exist", async () => {
    failSelect("trading_settings", "*", { message: 'relation "public.trading_settings" does not exist', code: "42P01" });
    expect(await readSettings(USER)).toMatchObject({ paused: false });
  });

  it("throws on a failed read, even one whose message names the table", async () => {
    failSelect("trading_settings", "*", { message: "permission denied for table trading_settings", code: "42501" });
    await expect(readSettings(USER)).rejects.toThrow(/could not be read/);
  });
});

describe("listPositionsWithOpen", () => {
  it("keeps an open position that is older than the page, once, after it", async () => {
    const at = (day: number) => new Date(Date.UTC(2026, 10, day)).toISOString();
    state.db.seed("trading_positions", [
      { id: "old-open", user_id: USER, status: "open", coin: "BTC", side: "long", mode: "paper", opened_at: at(1) },
      { id: "mid-closed", user_id: USER, status: "closed", coin: "ETH", side: "long", mode: "paper", opened_at: at(2) },
      { id: "new-closed", user_id: USER, status: "closed", coin: "SOL", side: "long", mode: "paper", opened_at: at(3) },
      { id: "new-open", user_id: USER, status: "open", coin: "SOL", side: "short", mode: "paper", opened_at: at(4) },
      { id: "theirs", user_id: "user-2", status: "open", coin: "BTC", side: "long", mode: "paper", opened_at: at(1) },
    ]);
    const positions = await listPositionsWithOpen(USER, 2);
    expect(positions.map((position) => position.id)).toEqual(["new-open", "new-closed", "old-open"]);
  });
});
