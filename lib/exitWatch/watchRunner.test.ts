import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "@/lib/test/supabase-fake";

/* The Exit Watch alert pass end to end on the server: the real claim, the
   real reading and decision, the real notice write, against a fake database
   and fixture providers — CoinGecko, Jupiter and the wallet's balance are
   all injected, and nothing reaches a network. Crossing, duplicate and
   parallel passes, a provider that times out or goes stale, paused rules
   and a balance that falls below the watched size. */

const state = vi.hoisted(() => ({ db: null as unknown as import("@/lib/test/supabase-fake").FakeSupabase }));

vi.mock("@/lib/supabase/server", () => ({ serviceClient: () => state.db }));
/* Delivery is injected per test (`notify`); the live module is never asked. */
vi.mock("@/lib/notifications/deliver", () => ({ anyChannel: () => false, channelsFor: () => ({ telegram: false, inbox: false, push: false }), recipientFor: async () => null, send: async () => undefined }));
vi.mock("@/lib/notifications/preferences", () => ({ notificationPreferences: async () => ({ exitWatchAlerts: false }) }));

import { USDC_MINT, type CheckDeps } from "@/lib/exitWatch/check";
import { FIXTURE_MINT } from "@/lib/exitWatch/__fixtures__/check";
import { WATCH_BATCH, WATCH_INTERVAL_MS, WATCH_RETRY_MS } from "@/lib/exitWatch/watch";
import { runExitWatchAlerts, type NotifyResult, type WatchDeps } from "@/lib/exitWatch/watchRunner";
import { RULE_COLUMNS } from "@/lib/exitWatch/watchStore";
import type { Outgoing } from "@/lib/notifications/deliver";
import type { TokenQuote } from "@/lib/market/coingecko/parse";
import type { IndicativeQuote, IndicativeQuoteRequest } from "@/lib/providers/jupiter";
import { fail, ok, type ToolResult } from "@/lib/providers/types";
import type { Holding } from "@/lib/solana/holdings";

const OWNER = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const RULE = "11111111-2222-4333-8444-555555555555";
const START = Date.parse("2026-12-08T12:00:00.000Z");

const iso = (ms: number) => new Date(ms).toISOString();

/** The world the pass sees. Each test sets what it needs. */
interface World {
  clock: number;
  /** USDC base units Jupiter returns for the 1,000-token size; a ToolResult for anything else. */
  out: string | ToolResult<IndicativeQuote> | "hang";
  /** How old CoinGecko's prices are. */
  priceAgeMs: number;
  /** What one swap could spend, in base units; "throw" for an RPC failure. */
  balance: string | "throw";
  onBalance?: () => void;
}

let world: World;

function listed(address: string): TokenQuote {
  return { address, priceUsd: 1, change24hPct: 0, observedAt: iso(world.clock - world.priceAgeMs), observedBy: "provider", basis: "aggregate" };
}

function quoteFor(request: IndicativeQuoteRequest, outAmount: string): ToolResult<IndicativeQuote> {
  return ok<IndicativeQuote>(
    {
      inputMint: request.inputMint,
      outputMint: request.outputMint,
      inAmount: request.amount,
      outAmount,
      minOutAmount: null,
      priceImpactPct: "0.2",
      feeBps: 5,
      feeMint: USDC_MINT,
      router: "iris",
      routeLabels: ["Raydium"],
      requestId: `req-${world.clock}`,
      networkFees: null,
      quotedAt: iso(world.clock),
    },
    "jupiter",
  );
}

function deps(): WatchDeps & { check: CheckDeps & { quote: ReturnType<typeof vi.fn> }; notify: ReturnType<typeof vi.fn>; readHolding: ReturnType<typeof vi.fn> } {
  const quote = vi.fn(async (request: IndicativeQuoteRequest) => {
    if (world.out === "hang") return new Promise<never>(() => undefined);
    return typeof world.out === "string" ? quoteFor(request, world.out) : world.out;
  });
  const check: CheckDeps & { quote: typeof quote } = {
    aggregate: async () => ({ tokens: new Map([[FIXTURE_MINT, listed(FIXTURE_MINT)], [USDC_MINT, listed(USDC_MINT)]]), fetchedAt: iso(world.clock) }),
    tokenData: async () => ({ tokens: new Map(), fetchedAt: iso(world.clock) }),
    pools: async () => ({ pools: [], fetchedAt: iso(world.clock) }),
    liquidityEvents: async () => ({ events: [], more: false, fetchedAt: iso(world.clock) }),
    quote: quote as unknown as CheckDeps["quote"] & typeof quote,
    source: () => ({ plan: "pro", name: "CoinGecko API", url: "https://www.coingecko.com/en/api", detail: "fixture" }),
    now: () => world.clock,
  };
  const readHolding = vi.fn(async (): Promise<Holding | null> => {
    world.onBalance?.();
    if (world.balance === "throw") throw new Error("RPC down");
    return { mint: FIXTURE_MINT, decimals: 6, amount: world.balance, sendable: world.balance, tokenProgram: null } as unknown as Holding;
  });
  const notify = vi.fn(async (): Promise<NotifyResult> => ({ channels: { telegram: true, inbox: true, push: true }, sent: true, errors: 0 }));
  return { check, readHolding, notify, siteUrl: "https://getelyra.xyz", ruleTimeoutMs: 50, budgetMs: 60_000 };
}

/** 1,000 WIF (six decimals) at $1, limit 100 bps: 995 USDC is 50 bps, 985 USDC is 150 bps. */
const WITHIN_50 = "995000000";
const WITHIN_95 = "990500000";
const WITHIN_80 = "992000000";
const OVER_150 = "985000000";

function seedRule(over: Record<string, unknown> = {}): void {
  state.db.seed("exit_watch_rules", [
    {
      id: RULE,
      user_id: "user-a",
      chain: "solana",
      owner: OWNER,
      mint: FIXTURE_MINT,
      native: false,
      symbol: "WIF",
      verified: true,
      input_decimals: 6,
      output_mint: USDC_MINT,
      output_decimals: 6,
      amount: "1000000000",
      max_shortfall_bps: 100,
      status: "active",
      state: "pending",
      armed: true,
      shortfall_bps: null,
      valid_at: null,
      evidence: null,
      checked_at: null,
      outcome: null,
      outcome_detail: null,
      balance: "5000000000",
      balance_short: false,
      balance_at: iso(START - 60_000),
      next_due_at: iso(START - 1_000),
      revision: 0,
      crossings: 0,
      created_at: iso(START - 3_600_000),
      updated_at: iso(START - 3_600_000),
      ...over,
    },
  ]);
}

const rule = () => state.db.rows("exit_watch_rules")[0] as Record<string, unknown>;
const notices = () => state.db.rows("exit_watch_notices");
/** Past the rule's next due time. */
const later = (ms = WATCH_INTERVAL_MS + 1_000) => {
  world.clock += ms;
};

beforeEach(() => {
  state.db = new FakeSupabase();
  world = { clock: START, out: WITHIN_50, priceAgeMs: 30_000, balance: "5000000000" };
});

describe("a threshold crossing", () => {
  it("creates one traceable notice that opens the right position, then re-arms only well inside the limit", async () => {
    seedRule();
    const live = deps();

    /* First valid reading: the baseline. Nothing to tell. */
    const first = await runExitWatchAlerts(live);
    expect(first).toMatchObject({ due: 1, evaluated: 1, valid: 1, fired: 0 });
    expect(rule()).toMatchObject({ state: "within", armed: true, shortfall_bps: "50", outcome: "valid", next_due_at: iso(START + WATCH_INTERVAL_MS) });
    /* The one exact size, into USDC, and nothing else. */
    expect(live.check.quote.mock.calls.map(([request]) => request)).toEqual([{ inputMint: FIXTURE_MINT, outputMint: USDC_MINT, amount: "1000000000" }]);

    /* Over the limit on the next valid reading: one notice. */
    later();
    world.out = OVER_150;
    const second = await runExitWatchAlerts(live);
    expect(second).toMatchObject({ evaluated: 1, valid: 1, fired: 1, notified: 1 });
    expect(notices()).toHaveLength(1);
    const notice = notices()[0] as Record<string, unknown>;
    expect(notice).toMatchObject({
      user_id: "user-a",
      rule_id: RULE,
      crossing: 1,
      mint: FIXTURE_MINT,
      amount: "1000000000",
      max_shortfall_bps: 100,
      state: "over",
      shortfall_bps: "150",
      previous_shortfall_bps: "50",
      previous_valid_at: iso(START),
      route: `/exit-watch?mint=${FIXTURE_MINT}&run=1`,
      observed_at: iso(world.clock),
      channels: { bell: true, telegram: true, inbox: true, push: true, errors: 0 },
    });
    expect(notice.delivered_at).toBe(iso(world.clock));
    /* The evidence it fired on travels with it: both prices, the quote, their times. */
    expect(notice.evidence).toMatchObject({
      checkedAt: iso(world.clock),
      token: { basis: "aggregate", priceUsd: "1", observedAt: iso(world.clock - 30_000) },
      usdc: { priceUsd: "1" },
      quote: { outAmount: OVER_150, quotedAt: iso(world.clock), requestId: `req-${world.clock}` },
      shortfallBps: "150",
    });
    expect(rule()).toMatchObject({ state: "over", armed: false, crossings: 1 });

    /* Sent once, as an exit_watch notice that opens the same position. */
    expect(live.notify).toHaveBeenCalledTimes(1);
    const [userId, message] = live.notify.mock.calls[0] as [string, Outgoing];
    expect(userId).toBe("user-a");
    expect(message).toMatchObject({ kind: "exit_watch", route: `/exit-watch?mint=${FIXTURE_MINT}&run=1` });
    expect(message.lines.at(-1)).toBe(`Open the position: https://getelyra.xyz/exit-watch?mint=${FIXTURE_MINT}&run=1`);

    /* Still over: no crossing. Back within, but at 95 bps: not re-armed, so going over again says nothing. */
    for (const out of [OVER_150, WITHIN_95, OVER_150]) {
      later();
      world.out = out;
      await runExitWatchAlerts(live);
    }
    expect(notices()).toHaveLength(1);
    expect(rule()).toMatchObject({ state: "over", armed: false });

    /* At 80 bps — under 90% of the limit — it re-arms; the next crossing is notice 2. */
    later();
    world.out = WITHIN_80;
    await runExitWatchAlerts(live);
    expect(rule()).toMatchObject({ state: "within", armed: true });
    later();
    world.out = OVER_150;
    await runExitWatchAlerts(live);
    expect(notices().map((row) => row.crossing)).toEqual([1, 2]);
    expect(live.notify).toHaveBeenCalledTimes(2);
  });

  it("tells about a route that has gone as a crossing of its own", async () => {
    seedRule({ state: "within", shortfall_bps: "50", valid_at: iso(START - WATCH_INTERVAL_MS) });
    world.out = fail<IndicativeQuote>("jupiter", "NOT_FOUND", "Jupiter found no route for this pair at this size.");
    const report = await runExitWatchAlerts(deps());
    expect(report.fired).toBe(1);
    expect(notices()[0]).toMatchObject({ state: "no_route", shortfall_bps: null, evidence: { quote: null, noRoute: "Jupiter found no route for this pair at this size." } });
  });
});

describe("repeat and parallel passes", () => {
  it("evaluates a due rule once and sends one notice when two passes run at the same time", async () => {
    seedRule({ state: "within", shortfall_bps: "50", valid_at: iso(START - WATCH_INTERVAL_MS) });
    world.out = OVER_150;
    const live = deps();
    const [a, b] = await Promise.all([runExitWatchAlerts(live), runExitWatchAlerts(live)]);
    expect(a.evaluated + b.evaluated).toBe(1);
    expect(a.skipped + b.skipped).toBe(1);
    expect(notices()).toHaveLength(1);
    expect(live.notify).toHaveBeenCalledTimes(1);
    expect(live.check.quote).toHaveBeenCalledTimes(1);
  });

  it("does nothing on a repeated pass before the rule is due again", async () => {
    seedRule({ state: "within", shortfall_bps: "50", valid_at: iso(START - WATCH_INTERVAL_MS) });
    world.out = OVER_150;
    const live = deps();
    await runExitWatchAlerts(live);
    const again = await runExitWatchAlerts(live);
    expect(again).toMatchObject({ due: 0, evaluated: 0, fired: 0 });
    expect(notices()).toHaveLength(1);
    expect(live.notify).toHaveBeenCalledTimes(1);
  });

  it("never sends a crossing whose notice already exists, and records the state it missed", async () => {
    /* A pass wrote notice 1 and died before recording the rule's state. */
    seedRule({ state: "within", shortfall_bps: "50", valid_at: iso(START - WATCH_INTERVAL_MS) });
    state.db.seed("exit_watch_notices", [{ id: "n-1", user_id: "user-a", rule_id: RULE, crossing: 1, state: "over", created_at: iso(START - 1_000) }]);
    world.out = OVER_150;
    const live = deps();
    const report = await runExitWatchAlerts(live);
    expect(report).toMatchObject({ fired: 0, duplicates: 1 });
    expect(notices()).toHaveLength(1);
    expect(live.notify).not.toHaveBeenCalled();
    expect(rule()).toMatchObject({ state: "over", armed: false, crossings: 1 });
  });

  it("re-quotes only a bounded batch of due rules, soonest first", async () => {
    for (let index = 0; index < WATCH_BATCH + 3; index += 1) {
      seedRule({ id: `rule-${String(index).padStart(2, "0")}`, amount: String(1_000_000 + index), next_due_at: iso(START - 60_000 + index) });
    }
    const live = deps();
    const report = await runExitWatchAlerts(live);
    expect(report).toMatchObject({ due: WATCH_BATCH, evaluated: WATCH_BATCH });
    expect(live.check.quote).toHaveBeenCalledTimes(WATCH_BATCH);
    const untouched = state.db.rows("exit_watch_rules").filter((row) => row.revision === 0).map((row) => row.id);
    expect(untouched).toEqual(["rule-08", "rule-09", "rule-10"]);
  });
});

describe("a failed or stale read", () => {
  const previous = { state: "within", shortfall_bps: "50", valid_at: iso(START - WATCH_INTERVAL_MS), evidence: { checkedAt: iso(START - WATCH_INTERVAL_MS) } };

  it("leaves the previous valid state intact when the quote times out, and tries again soon", async () => {
    seedRule(previous);
    world.out = "hang";
    const report = await runExitWatchAlerts(deps());
    expect(report).toMatchObject({ evaluated: 1, valid: 0, unreadable: 1, fired: 0 });
    expect(rule()).toMatchObject({
      ...previous,
      armed: true,
      outcome: "quote_error",
      outcome_detail: "The balance, price or quote did not answer in time.",
      checked_at: iso(START),
      next_due_at: iso(START + WATCH_RETRY_MS),
      revision: 2,
    });
    expect(notices()).toHaveLength(0);

    /* The next good reading is compared with the last good one, so the crossing is still caught. */
    later(WATCH_RETRY_MS + 1_000);
    world.out = OVER_150;
    expect((await runExitWatchAlerts(deps())).fired).toBe(1);
    expect(notices()[0]).toMatchObject({ previous_shortfall_bps: "50", previous_valid_at: previous.valid_at });
  });

  it("leaves it intact on a stale CoinGecko price, a Jupiter error and a rate limit — each named", async () => {
    for (const [setup, outcome] of [
      [() => (world.priceAgeMs = 20 * 60_000), "stale_reference"],
      [() => (world.out = fail<IndicativeQuote>("jupiter", "UPSTREAM_UNAVAILABLE", "Jupiter did not answer.")), "quote_error"],
      [() => (world.out = fail<IndicativeQuote>("jupiter", "RATE_LIMIT", "Jupiter's rate limit was reached.")), "rate_limited"],
    ] as const) {
      state.db = new FakeSupabase();
      world = { clock: START, out: OVER_150, priceAgeMs: 30_000, balance: "5000000000" };
      seedRule(previous);
      setup();
      const report = await runExitWatchAlerts(deps());
      expect(report.fired).toBe(0);
      expect(rule()).toMatchObject({ ...previous, outcome });
      expect(notices()).toHaveLength(0);
    }
  });
});

describe("paused rules", () => {
  it("are never read, quoted or told about", async () => {
    seedRule({ status: "paused", state: "within", shortfall_bps: "50" });
    world.out = OVER_150;
    const live = deps();
    const report = await runExitWatchAlerts(live);
    expect(report).toMatchObject({ due: 0, evaluated: 0 });
    expect(live.readHolding).not.toHaveBeenCalled();
    expect(live.check.quote).not.toHaveBeenCalled();
    expect(notices()).toHaveLength(0);
  });

  it("drop a reading when the person pauses mid-pass", async () => {
    seedRule({ state: "within", shortfall_bps: "50" });
    world.out = WITHIN_50;
    /* The person pauses while the balance is being read: their write bumps the revision. */
    world.onBalance = () => {
      const row = rule();
      Object.assign(row, { status: "paused", revision: Number(row.revision) + 1 });
    };
    const report = await runExitWatchAlerts(deps());
    expect(report.notes).toContain(`rule ${RULE}: changed while it was read; reading dropped`);
    expect(rule()).toMatchObject({ status: "paused", outcome: null, checked_at: null });
  });
});

describe("the wallet's balance", () => {
  it("below the watched size marks the rule short, without quoting or touching its state", async () => {
    seedRule({ state: "within", shortfall_bps: "50" });
    world.balance = "400000000";
    const live = deps();
    const report = await runExitWatchAlerts(live);
    expect(report).toMatchObject({ short: 1, valid: 0 });
    expect(live.check.quote).not.toHaveBeenCalled();
    expect(rule()).toMatchObject({ state: "within", shortfall_bps: "50", balance_short: true, balance: "400000000", outcome: "balance_short" });

    /* Topped back up: the next pass reads it again and clears the flag. */
    later();
    world.balance = "5000000000";
    await runExitWatchAlerts(live);
    expect(rule()).toMatchObject({ balance_short: false, balance: "5000000000", outcome: "valid" });
  });

  it("unread, quotes nothing and keeps everything as it was", async () => {
    seedRule({ state: "within", shortfall_bps: "50", balance: "5000000000" });
    world.balance = "throw";
    const live = deps();
    expect((await runExitWatchAlerts(live)).unreadable).toBe(1);
    expect(live.check.quote).not.toHaveBeenCalled();
    expect(rule()).toMatchObject({ state: "within", balance: "5000000000", balance_short: false, outcome: "balance_unknown" });
  });
});

describe("before the migration", () => {
  it("reports that there is nothing to watch, and does not throw", async () => {
    state.db.failRead("exit_watch_rules", RULE_COLUMNS, { message: "relation does not exist", code: "42P01" });
    const report = await runExitWatchAlerts(deps());
    expect(report).toMatchObject({ due: 0, evaluated: 0, notes: ["exit_watch_rules is not set up on this database"] });
  });
});
