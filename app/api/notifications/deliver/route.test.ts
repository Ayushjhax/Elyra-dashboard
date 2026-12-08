import { beforeEach, describe, expect, it, vi } from "vitest";

/* The five-minute tick's route: its secret, its dry run, and the order of
   its passes — with Exit Watch's alert and receipt passes after Scout and before
   delivery. Every pass is a stub that records that it ran. */

const { ran, pass } = vi.hoisted(() => {
  const ran = { order: [] as string[], authorised: true, exitWatchFails: false, receiptsFail: false };
  const pass = (name: string, result: Record<string, unknown> = { ok: true }) => async () => {
    ran.order.push(name);
    return result;
  };
  return { ran, pass };
});

vi.mock("@/lib/notifications/cron", () => ({ cronAuthorised: () => ran.authorised }));
vi.mock("@/lib/autotrade/engine", () => ({ runAutotrade: pass("automation") }));
vi.mock("@/lib/copy/engine", () => ({ runCopy: pass("copy") }));
vi.mock("@/lib/funds/run", () => ({ runFunds: pass("funds") }));
vi.mock("@/lib/arena/engine", () => ({ runArena: pass("arena") }));
vi.mock("@/lib/events/engine", () => ({ runEvents: pass("events") }));
vi.mock("@/lib/desk/tick", () => ({ runDeskTick: pass("desk") }));
vi.mock("@/lib/rails/run", () => ({ runRails: pass("rails") }));
vi.mock("@/lib/insider/server", () => ({ runInsiderScan: pass("insider") }));
vi.mock("@/lib/scout/engine", () => ({ runScoutTick: pass("scout") }));
vi.mock("@/lib/exitWatch/watchRunner", () => ({
  runExitWatchAlerts: async () => {
    ran.order.push("exitWatch");
    if (ran.exitWatchFails) throw new Error("CoinGecko is down");
    return { due: 1, evaluated: 1, fired: 1 };
  },
}));
vi.mock("@/lib/exitWatch/receiptServer", () => ({
  runExitWatchReceipts: async () => {
    ran.order.push("exitWatchReceipts");
    if (ran.receiptsFail) throw new Error("RPC is down");
    return { looked: 1, settled: 1, pending: 0 };
  },
}));
vi.mock("@/lib/notifications/deliver", () => ({ deliverNotifications: pass("deliver", { scanned: 0, sent: 0, skipped: 0, errors: 0 }) }));

import { GET, POST } from "@/app/api/notifications/deliver/route";

beforeEach(() => {
  ran.order = [];
  ran.authorised = true;
  ran.exitWatchFails = false;
  ran.receiptsFail = false;
});

describe("the delivery tick", () => {
  it("refuses a caller without the secret, and runs nothing", async () => {
    ran.authorised = false;
    expect((await GET(new Request("http://localhost/api/notifications/deliver"))).status).toBe(401);
    expect(ran.order).toEqual([]);
  });

  it("dry run answers and runs no pass, Exit Watch's included", async () => {
    const response = await GET(new Request("http://localhost/api/notifications/deliver?dryRun=1"));
    expect(await response.json()).toMatchObject({ dryRun: true, authorised: true });
    expect(ran.order).toEqual([]);
  });

  it("runs Exit Watch's alerts and then its receipts after Scout and before delivery, and reports them", async () => {
    const body = (await (await POST(new Request("http://localhost/api/notifications/deliver", { method: "POST" }))).json()) as Record<string, unknown>;
    expect(ran.order).toEqual(["automation", "copy", "funds", "arena", "events", "desk", "rails", "insider", "scout", "exitWatch", "exitWatchReceipts", "deliver"]);
    expect(body.exitWatch).toEqual({ due: 1, evaluated: 1, fired: 1 });
    expect(body.exitWatchReceipts).toEqual({ looked: 1, settled: 1, pending: 0 });
    expect(body.scout).toEqual({ ok: true });
  });

  it("keeps a failed Exit Watch pass to itself", async () => {
    ran.exitWatchFails = true;
    const body = (await (await GET(new Request("http://localhost/api/notifications/deliver"))).json()) as Record<string, unknown>;
    expect(body.exitWatch).toEqual({ error: "CoinGecko is down" });
    expect(ran.order.at(-1)).toBe("deliver");
    expect(body).toMatchObject({ scanned: 0, sent: 0 });
  });

  it("keeps a failed receipt pass to itself", async () => {
    ran.receiptsFail = true;
    const body = (await (await GET(new Request("http://localhost/api/notifications/deliver"))).json()) as Record<string, unknown>;
    expect(body.exitWatchReceipts).toEqual({ error: "RPC is down" });
    expect(body.exitWatch).toEqual({ due: 1, evaluated: 1, fired: 1 });
    expect(ran.order.at(-1)).toBe("deliver");
  });
});
