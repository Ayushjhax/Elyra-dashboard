import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "@/lib/test/supabase-fake";

/* Exit Watch receipts, end to end on the server: the real receipt rules, the
   real RPC client reading a stubbed node, real wire bytes and a fake
   database. A receipt is about the order's own signature only, settles once,
   and states a fill only when the chain shows exactly the order's sale. */

const state = vi.hoisted(() => ({
  db: null as unknown as FakeSupabase,
  user: null as null | { privyDid: string; userId: string | null; solanaAddress: string | null },
}));

vi.mock("@/lib/supabase/server", () => ({ serviceClient: () => state.db }));
vi.mock("@/lib/auth/session", async () => {
  const { NextResponse } = await import("next/server");
  return {
    getSessionUser: async () => state.user,
    profileUnavailable: () => NextResponse.json({ error: "unavailable", unconfigured: true }, { status: 503 }),
  };
});
vi.mock("@/lib/personalized/session", () => ({ rateLimited: () => false }));

import { GET, POST } from "@/app/api/exit-watch/receipts/route";
import { landedSale, rpcStub, USDC, USDT, WIF, WSOL, type Sale } from "@/lib/exitWatch/__fixtures__/receipt";
import { OTHER_WALLET, WALLET } from "@/lib/exitWatch/__fixtures__/sale";
import type { SaleReceipt } from "@/lib/exitWatch/receipt";
import { liveReceiptDeps, runExitWatchReceipts, verifySale } from "@/lib/exitWatch/receiptServer";
import { transactionParts } from "@/lib/exitWatch/saleServer";
import { getTransactionRecord } from "@/lib/solana/rpc";

const A = { privyDid: "did:privy:a", userId: "user-a", solanaAddress: WALLET };

let serial = 0;
const uuid = () => `00000000-0000-4000-8000-${String((serial += 1)).padStart(12, "0")}`;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

const chain = {
  transactions: new Map<string, Record<string, unknown> | null>(),
  statuses: new Map<string, Record<string, unknown> | null>(),
  calls: [] as string[],
};

const BENCHMARK = {
  status: "fresh",
  token: { basis: "aggregate", mint: WIF, priceUsd: "0.9984", observedAt: "2026-12-08T11:24:10.000Z", observedBy: "provider", stale: false, reserveUsd: null, volume24hUsd: null, change24hPct: null },
  usdc: { basis: "aggregate", mint: USDC, priceUsd: "0.9998", observedAt: "2026-12-08T11:24:05.000Z", observedBy: "provider", stale: false, reserveUsd: null, volume24hUsd: null, change24hPct: null },
  fetchedAt: "2026-12-08T11:24:50.000Z",
};

/** A selection and its sent order for `sale`, as Part 6 leaves them: the order holds the sale's signature and its bytes' digest. */
function seedSale(
  sale: Sale,
  over: { userId?: string; native?: boolean; order?: Record<string, unknown>; selection?: Record<string, unknown> } = {},
): { orderId: string; selectionId: string } {
  const native = over.native === true;
  const selectionId = uuid();
  const orderId = uuid();
  const userId = over.userId ?? "user-a";
  const digest = transactionParts(sale.wire)?.messageDigest;
  if (digest === undefined) throw new Error("fixture: wire did not decode");
  state.db.seed("exit_watch_selections", [
    {
      id: selectionId,
      user_id: userId,
      chain: "solana",
      owner: WALLET,
      mint: native ? WSOL : WIF,
      native,
      symbol: native ? "SOL" : "WIF",
      verified: true,
      input_decimals: native ? 9 : 6,
      output_mint: USDC,
      output_decimals: 6,
      amount: native ? "2000000000" : "250000000",
      percents: [25],
      check_digest: "c".repeat(64),
      checked_at: ago(4 * 60_000),
      tolerance_bps: "100",
      reference: BENCHMARK,
      indicative: { outAmount: "246190000", outAmountDecimal: "246.19", minOutAmount: null, router: "iris", routeLabels: [], feeBps: 5, feeMint: USDC, priceImpactPct: "0.1", quotedAt: "2026-12-08T11:20:00.000Z", requestId: "req-check" },
      reference_usd: "250",
      quoted_usd: "246.19",
      shortfall_bps: "152.4",
      within_tolerance: false,
      balance: "1000000000",
      balance_at: ago(4 * 60_000),
      expires_at: new Date(Date.now() + 26 * 60_000).toISOString(),
      created_at: ago(4 * 60_000),
      ...over.selection,
    },
  ]);
  state.db.seed("exit_watch_orders", [
    {
      id: orderId,
      user_id: userId,
      selection_id: selectionId,
      owner: WALLET,
      input_mint: native ? WSOL : WIF,
      output_mint: USDC,
      in_amount: native ? "2000000000" : "250000000",
      out_amount: "246512034",
      min_out_amount: "245279473",
      slippage_bps: 50,
      price_impact_pct: "0.118",
      fee_bps: 5,
      fee_mint: USDC,
      router: "iris",
      route_labels: ["Meteora DAMM v2"],
      network_fees: { signatureLamports: "5000", prioritizationLamports: "41250", rentLamports: "0", totalLamports: "46250", payer: WALLET },
      request_id: `req-${orderId}`,
      quoted_at: "2026-12-08T11:24:51.000Z",
      expires_at: ago(-60_000),
      transaction_digest: digest,
      benchmark: BENCHMARK,
      status: "submitted",
      signature: sale.signature,
      submitted_at: ago(3 * 60_000),
      submitted_digest: digest,
      same_transaction: true,
      outcome_at: ago(3 * 60_000),
      submit_error: null,
      created_at: ago(3 * 60_000 + 5_000),
      ...over.order,
    },
  ]);
  return { orderId, selectionId };
}

const check = (body: unknown) => POST(new Request("http://localhost/api/exit-watch/receipts", { method: "POST", body: JSON.stringify(body) }));
async function receiptOf(body: unknown): Promise<SaleReceipt> {
  const response = await check(body);
  expect(response.status).toBe(200);
  return ((await response.json()) as { receipt: SaleReceipt }).receipt;
}

/** The wallet's USDC change worked out straight from the node's token balances, apart from any receipt code. */
type MetaBalance = { owner: string; mint: string; uiTokenAmount: { amount: string } };
function usdcDeltaFromMeta(sale: Sale, owner = WALLET): bigint {
  const meta = (sale.result as { meta: { preTokenBalances: MetaBalance[]; postTokenBalances: MetaBalance[] } }).meta;
  const total = (list: MetaBalance[]) =>
    list.filter((entry) => entry.owner === owner && entry.mint === USDC).reduce((sum, entry) => sum + BigInt(entry.uiTokenAmount.amount), BigInt(0));
  return total(meta.postTokenBalances) - total(meta.preTokenBalances);
}

beforeEach(() => {
  state.db = new FakeSupabase();
  state.user = A;
  chain.transactions = new Map();
  chain.statuses = new Map();
  chain.calls = [];
  vi.stubEnv("SOLANA_RPC_URL", "https://rpc.test.invalid");
  vi.stubGlobal("fetch", rpcStub(chain));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/exit-watch/receipts", () => {
  it("needs a signed-in account and one of its own sent orders", async () => {
    const sale = landedSale();
    const { orderId } = seedSale(sale);
    state.user = null;
    expect((await check({ orderId })).status).toBe(401);
    state.user = { ...A, userId: null };
    expect((await check({ orderId })).status).toBe(503);
    state.user = A;
    expect((await check({ orderId: "not-a-uuid" })).status).toBe(400);

    /* Another account's order is one that does not exist. */
    const theirs = seedSale(landedSale({ seed: 22 }), { userId: "user-b" });
    const response = await check({ orderId: theirs.orderId });
    expect(response.status).toBe(404);
    expect((await response.json()).code).toBe("order_not_found");

    /* A previewed order that was never sent has nothing to check. */
    const unsent = seedSale(landedSale({ seed: 23 }), { order: { status: "previewed", signature: null, submitted_at: null } });
    const never = await check({ orderId: unsent.orderId });
    expect(never.status).toBe(409);
    expect((await never.json()).code).toBe("not_submitted");
    expect(chain.calls).toEqual([]);
    expect(state.db.rows("exit_watch_receipts")).toHaveLength(0);
  });

  it("verifies a fill: the USDC is the wallet's own credit on-chain, set beside the benchmark and the quote", async () => {
    const sale = landedSale();
    chain.transactions.set(sale.signature, sale.result);
    const { orderId } = seedSale(sale);

    const receipt = await receiptOf({ orderId, signature: sale.signature });
    expect(receipt).toMatchObject({ status: "verified", code: null, settled: true, signature: sale.signature, slot: 389_120_455, blockTime: "2026-12-08T12:46:40.000Z" });

    /* The USDC shown is exactly what the node's balances say the wallet gained. */
    const onChain = usdcDeltaFromMeta(sale);
    expect(onChain).toBe(BigInt(246_498_112));
    expect(receipt.figures.fill?.usdc).toBe("246.498112");
    expect(state.db.rows("exit_watch_receipts")[0]).toMatchObject({ output_credit: onChain.toString(), input_debit: "250000000" });

    /* The three figures, one unit, for the same 250 WIF. */
    expect(receipt.figures.unit).toBe("USDC");
    expect(receipt.figures.input.amountDecimal).toBe("250");
    expect(receipt.figures.benchmark).toMatchObject({ usdc: "249.64993", observedAt: "2026-12-08T11:24:10.000Z", usdcObservedAt: "2026-12-08T11:24:05.000Z" });
    expect(receipt.figures.quote).toMatchObject({ usdc: "246.512034", quotedAt: "2026-12-08T11:24:51.000Z", router: "iris" });
    expect(receipt.figures.benchmarkToQuote).toEqual({ usdc: "-3.137896", bps: "-125.69" });
    expect(receipt.figures.quoteToFill).toEqual({ usdc: "-0.013922", bps: "-0.56" });
    expect(receipt.figures.benchmarkToFill).toEqual({ usdc: "-3.151818", bps: "-126.25" });

    /* The network fee is SOL, shown on its own and never taken from the USDC. */
    expect(receipt.network).toEqual({ feeLamports: "5000", rentLamports: "0", otherSolLamports: "0" });
    /* The check's earlier indicative quote stays separate. */
    expect(receipt.indicative).toMatchObject({ outAmount: "246190000", router: "iris" });

    const [row] = state.db.rows("exit_watch_receipts");
    expect(row).toMatchObject({
      user_id: "user-a",
      order_id: orderId,
      signature: sale.signature,
      owner: WALLET,
      status: "verified",
      code: null,
      fee_lamports: "5000",
      rent_lamports: "0",
      other_sol_lamports: "0",
      transaction_digest: transactionParts(sale.wire)?.messageDigest,
      movements: [
        { mint: WIF, decimals: 6, delta: "-250000000" },
        { mint: USDC, decimals: 6, delta: "246498112" },
      ],
    });
  });

  it("answers a settled receipt from the record, however often it is asked and whatever the node says later", async () => {
    const sale = landedSale();
    chain.transactions.set(sale.signature, sale.result);
    const { orderId } = seedSale(sale);

    const first = await receiptOf({ orderId });
    const callsAfterFirst = chain.calls.length;
    chain.transactions.delete(sale.signature);
    const second = await receiptOf({ orderId, signature: sale.signature });
    expect(second).toEqual(first);
    expect(chain.calls.length).toBe(callsAfterFirst);
    expect(state.db.rows("exit_watch_receipts")).toHaveLength(1);
  });

  it("writes one receipt when two looks race", async () => {
    const sale = landedSale();
    chain.transactions.set(sale.signature, sale.result);
    const { orderId } = seedSale(sale);
    const [one, two] = await Promise.all([receiptOf({ orderId }), receiptOf({ orderId })]);
    expect(one.status).toBe("verified");
    expect(two).toEqual(one);
    expect(state.db.rows("exit_watch_receipts")).toHaveLength(1);
  });

  it("stays pending while the node has not seen it, then settles when it lands", async () => {
    const sale = landedSale();
    const { orderId } = seedSale(sale);

    const unseen = await receiptOf({ orderId });
    expect(unseen).toMatchObject({ status: "pending", code: "not_seen", settled: false, figures: { fill: null, quoteToFill: null } });
    expect(unseen.figures.quote.usdc).toBe("246.512034");
    expect(chain.calls).toEqual(["getTransaction", "getSignatureStatuses"]);
    expect(state.db.rows("exit_watch_receipts")).toHaveLength(0);

    chain.statuses.set(sale.signature, { slot: 389_120_455, confirmations: 0, err: null, confirmationStatus: "processed" });
    expect(await receiptOf({ orderId })).toMatchObject({ status: "pending", code: "seen" });
    expect(state.db.rows("exit_watch_receipts")).toHaveLength(0);

    chain.transactions.set(sale.signature, sale.result);
    expect(await receiptOf({ orderId })).toMatchObject({ status: "verified", settled: true });
    expect(state.db.rows("exit_watch_receipts")).toHaveLength(1);
  });

  it("calls a sale that never landed failed once its blockhash cannot still be valid", async () => {
    const sale = landedSale();
    const { orderId } = seedSale(sale, { order: { submitted_at: ago(6 * 60_000) } });
    const receipt = await receiptOf({ orderId });
    expect(receipt).toMatchObject({ status: "failed", code: "not_landed", settled: true, network: null, figures: { fill: null } });
    expect(state.db.rows("exit_watch_receipts")[0]).toMatchObject({ status: "failed", code: "not_landed", slot: null, fee_lamports: null, transaction_digest: null });
  });

  it("records a landed failure with the fee it still paid and no fill", async () => {
    const sale = landedSale({ err: { InstructionError: [0, { Custom: 6001 }] } });
    chain.transactions.set(sale.signature, sale.result);
    const { orderId } = seedSale(sale);
    const receipt = await receiptOf({ orderId });
    expect(receipt).toMatchObject({ status: "failed", code: "onchain_error", network: { feeLamports: "5000", rentLamports: "0" }, figures: { fill: null, quoteToFill: null } });
    /* A failed transaction reverts its swap: nothing moved but the fee. */
    expect(receipt.movements).toEqual([]);
    expect(state.db.rows("exit_watch_receipts")[0]).toMatchObject({ onchain_error: { InstructionError: [0, { Custom: 6001 }] }, output_credit: null, movements: [] });
  });

  it("refuses a signature from the browser that is not the order's own, and checks nothing", async () => {
    const sale = landedSale();
    const spoof = landedSale({ seed: 40 });
    chain.transactions.set(sale.signature, sale.result);
    chain.transactions.set(spoof.signature, spoof.result);
    const { orderId } = seedSale(sale);
    const response = await check({ orderId, signature: spoof.signature });
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("unrelated_signature");
    expect(chain.calls).toEqual([]);
    expect(state.db.rows("exit_watch_receipts")).toHaveLength(0);
  });

  it("rejects an order whose signature leads to another transaction, and keeps none of its movements", async () => {
    const sale = landedSale();
    /* Same signer and signature, different bytes: not the transaction Exit Watch built. */
    const other = landedSale({ blockhash: 9, credit: BigInt(999_000_000) });
    chain.transactions.set(sale.signature, other.result);
    const { orderId } = seedSale(sale);
    const receipt = await receiptOf({ orderId });
    expect(receipt).toMatchObject({ status: "rejected", code: "other_transaction", network: null, movements: [], figures: { fill: null } });
    expect(state.db.rows("exit_watch_receipts")[0]).toMatchObject({ movements: [], fee_lamports: null, output_credit: null, onchain_error: null });
  });

  it("rejects a version-1 transaction as one Exit Watch never built", async () => {
    const sale = landedSale({ version: 1 });
    chain.transactions.set(sale.signature, sale.result);
    const { orderId } = seedSale(sale);
    expect(await receiptOf({ orderId })).toMatchObject({ status: "rejected", code: "other_transaction" });
  });

  it("rejects another wallet as signer", async () => {
    const sale = landedSale({ feePayer: OTHER_WALLET });
    chain.transactions.set(sale.signature, sale.result);
    const { orderId } = seedSale(sale);
    expect(await receiptOf({ orderId })).toMatchObject({ status: "rejected", code: "other_signer", network: null, figures: { fill: null } });
  });

  it("rejects the wrong input mint, a mismatched size and a credit that is not USDC", async () => {
    const wrongMint = landedSale({ seed: 31, inputMint: USDT });
    const wrongSize = landedSale({ seed: 32, debit: BigInt(200_000_000) });
    const notUsdc = landedSale({ seed: 33, outputMint: USDT });
    for (const sale of [wrongMint, wrongSize, notUsdc]) chain.transactions.set(sale.signature, sale.result);

    expect(await receiptOf(seedSale(wrongMint))).toMatchObject({ status: "rejected", code: "wrong_input", figures: { fill: null } });
    const size = await receiptOf(seedSale(wrongSize));
    /* The wallet signed and paid for it, so its fee is shown — never its USDC as a fill. */
    expect(size).toMatchObject({ status: "rejected", code: "size_mismatch", figures: { fill: null }, network: { feeLamports: "5000" } });
    /* What did move is kept to show, never presented as the order's fill. */
    expect(size.movements).toContainEqual({ mint: WIF, decimals: 6, delta: "-200000000" });
    expect(await receiptOf(seedSale(notUsdc))).toMatchObject({ status: "rejected", code: "no_usdc_credit", figures: { fill: null } });
    expect(state.db.rows("exit_watch_receipts").map((row) => row.input_debit)).toEqual([null, "200000000", "250000000"]);
  });

  it("will not state a fill when another of the wallet's tokens also moved", async () => {
    const sale = landedSale({ extra: { mint: USDT, delta: BigInt(-1_000_000) } });
    chain.transactions.set(sale.signature, sale.result);
    const receipt = await receiptOf(seedSale(sale));
    expect(receipt).toMatchObject({ status: "unsupported", code: "extra_movements", figures: { fill: null } });
    expect(receipt.movements).toHaveLength(3);
  });

  it("states nothing without the node's execution record", async () => {
    const sale = landedSale({ noMeta: true });
    chain.transactions.set(sale.signature, sale.result);
    expect(await receiptOf(seedSale(sale))).toMatchObject({ status: "unsupported", code: "no_record", network: null });
  });

  it("keeps a new USDC account's deposit and a tip apart from the USDC received", async () => {
    const sale = landedSale({ createUsdcAccount: true, tip: 1_000_000 });
    chain.transactions.set(sale.signature, sale.result);
    const receipt = await receiptOf(seedSale(sale));
    expect(receipt).toMatchObject({ status: "verified", network: { feeLamports: "5000", rentLamports: "2039280", otherSolLamports: "1000000" } });
    expect(receipt.figures.fill?.usdc).toBe("246.498112");
    expect(usdcDeltaFromMeta(sale)).toBe(BigInt(246_498_112));
  });

  describe("native SOL", () => {
    it("verifies the SOL sold apart from the fee and a tip", async () => {
      const sale = landedSale({ native: true, tip: 1_000_000 });
      chain.transactions.set(sale.signature, sale.result);
      const receipt = await receiptOf(seedSale(sale, { native: true }));
      expect(receipt).toMatchObject({ status: "verified", token: { native: true, symbol: "SOL" }, network: { feeLamports: "5000", otherSolLamports: "1000000" } });
      expect(receipt.figures.input.amountDecimal).toBe("2");
      expect(state.db.rows("exit_watch_receipts")[0]).toMatchObject({ input_mint: WSOL, input_debit: "2000000000", output_credit: "246498112" });
    });

    it("leaves SOL that no transfer explains unsupported", async () => {
      const sale = landedSale({ native: true, unexplainedLamports: 777 });
      chain.transactions.set(sale.signature, sale.result);
      expect(await receiptOf(seedSale(sale, { native: true }))).toMatchObject({ status: "unsupported", code: "sol_unaccounted", figures: { fill: null } });
    });
  });
});

describe("GET /api/exit-watch/receipts", () => {
  it("lists this account's sent sales newest first, settled or pending, and nothing else", async () => {
    const settled = landedSale({ seed: 51 });
    chain.transactions.set(settled.signature, settled.result);
    const older = seedSale(settled, { order: { submitted_at: ago(10 * 60_000) } });
    await receiptOf({ orderId: older.orderId });
    const newer = seedSale(landedSale({ seed: 52 }), { order: { submitted_at: ago(60_000) } });
    seedSale(landedSale({ seed: 53 }), { order: { status: "previewed", signature: null, submitted_at: null } });
    seedSale(landedSale({ seed: 54 }), { userId: "user-b" });
    const calls = chain.calls.length;

    const response = await GET(new Request("http://localhost/api/exit-watch/receipts"));
    expect(response.status).toBe(200);
    const { receipts } = (await response.json()) as { receipts: SaleReceipt[] };
    expect(receipts.map((receipt) => [receipt.orderId, receipt.status])).toEqual([
      [newer.orderId, "pending"],
      [older.orderId, "verified"],
    ]);
    /* A list reads the database only. */
    expect(chain.calls.length).toBe(calls);

    state.user = null;
    expect((await GET(new Request("http://localhost/api/exit-watch/receipts"))).status).toBe(401);
  });
});

describe("verifySale", () => {
  it("reads a fresh sale a few times before calling it pending", async () => {
    const sale = landedSale();
    const { orderId } = seedSale(sale, { order: { submitted_at: ago(5_000) } });
    const waits: number[] = [];
    let reads = 0;
    const result = await verifySale({
      userId: "user-a",
      orderId,
      deps: {
        ...liveReceiptDeps,
        read: async (signature) => (++reads < 3 ? null : getTransactionRecord(signature)),
        wait: async (ms) => {
          waits.push(ms);
          chain.transactions.set(sale.signature, sale.result);
        },
      },
    });
    expect(result.ok && result.receipt.status).toBe("verified");
    expect(waits).toEqual([1_500, 1_500]);
  });

  it("is pending, not failed, while the node cannot be read or is not configured", async () => {
    const { orderId } = seedSale(landedSale(), { order: { submitted_at: ago(10 * 60_000) } });
    const down = await verifySale({
      userId: "user-a",
      orderId,
      deps: {
        ...liveReceiptDeps,
        read: async () => {
          throw new Error("upstream down");
        },
      },
    });
    expect(down.ok && down.receipt).toMatchObject({ status: "pending", code: "unavailable" });

    vi.stubEnv("SOLANA_RPC_URL", "");
    const unset = await verifySale({ userId: "user-a", orderId });
    expect(unset.ok && unset.receipt).toMatchObject({ status: "pending", code: "unconfigured" });
    expect(state.db.rows("exit_watch_receipts")).toHaveLength(0);
  });
});

describe("runExitWatchReceipts", () => {
  it("settles a few unsettled sales from the last day and leaves settled ones alone", async () => {
    const settled = landedSale({ seed: 61 });
    const landed = landedSale({ seed: 62 });
    const waiting = landedSale({ seed: 63 });
    const extra = landedSale({ seed: 64 });
    for (const sale of [settled, landed, extra]) chain.transactions.set(sale.signature, sale.result);
    const first = seedSale(settled, { order: { submitted_at: ago(40 * 60_000) } });
    await receiptOf({ orderId: first.orderId });
    seedSale(landed, { order: { submitted_at: ago(30 * 60_000) } });
    seedSale(waiting, { order: { submitted_at: ago(3 * 60_000) } });
    seedSale(extra, { order: { submitted_at: ago(60_000) } });
    /* Sent over a day ago: not the tick's to look at. */
    seedSale(landedSale({ seed: 65 }), { order: { submitted_at: ago(25 * 60 * 60_000) } });

    expect(await runExitWatchReceipts({ limit: 2 })).toEqual({ looked: 2, settled: 1, pending: 1 });
    expect(state.db.rows("exit_watch_receipts")).toHaveLength(2);
    expect(await runExitWatchReceipts()).toEqual({ looked: 2, settled: 1, pending: 1 });
    expect(state.db.rows("exit_watch_receipts").map((row) => row.signature).sort()).toEqual([settled.signature, landed.signature, extra.signature].sort());
  });

  it("skips when the table is not there yet", async () => {
    const missing = { from: () => ({ select: () => ({ not: () => ({ gte: () => ({ order: () => ({ limit: async () => ({ data: null, error: { code: "42P01", message: "relation does not exist" } }) }) }) }) }) }) };
    state.db = missing as unknown as FakeSupabase;
    expect(await runExitWatchReceipts()).toEqual({ looked: 0, settled: 0, pending: 0, skipped: "unconfigured" });
  });
});
