import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "@/lib/test/supabase-fake";

/* A sale reviewed from Exit Watch through Elyra's own swap routes:
   /api/swap/build and /api/swap/submit, with a fake database, a fixture
   wallet, Jupiter's order and execute mocked, and real wire transactions.

   The swap path is the one every swap takes; a request that names an
   Exit Watch selection is held to it, and its order and signature are
   recorded. A request that names none is untouched. */

const state = vi.hoisted(() => ({
  db: null as unknown as import("@/lib/test/supabase-fake").FakeSupabase,
  session: null as null | { userId: string | null; solanaAddress: string | null; sessionWallet: null; addressesUnresolved: boolean },
  previewSwap: vi.fn(),
  guard: vi.fn(),
  execute: vi.fn(),
  position: vi.fn(),
  reference: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ serviceClient: () => state.db }));
vi.mock("@/lib/personalized/session", async () => {
  const { NextResponse } = await import("next/server");
  return {
    resolve: async () => (state.session === null ? { response: NextResponse.json({ error: "Not signed in" }, { status: 401 }) } : { session: state.session }),
  };
});
vi.mock("@/lib/solana/swapGuard", () => ({ guardSwap: state.guard }));
vi.mock("@/lib/trade", async (original) => ({ ...(await original<typeof import("@/lib/trade")>()), previewSwap: state.previewSwap }));
vi.mock("@/lib/providers/jupiter", async (original) => ({ ...(await original<typeof import("@/lib/providers/jupiter")>()), jupiterSwapExecute: state.execute }));
vi.mock("@/lib/exitWatch/check", async (original) => ({
  ...(await original<typeof import("@/lib/exitWatch/check")>()),
  holdingPosition: state.position,
  readReference: state.reference,
}));

import { POST as buildRoute } from "@/app/api/swap/build/route";
import { POST as submitRoute } from "@/app/api/swap/submit/route";
import { FIXTURE_MINT as WIF, FIXTURE_USDC as USDC } from "@/lib/exitWatch/__fixtures__/check";
import { fakeSignature, holding, holdingCheck, OTHER_WALLET, WALLET, wireTransaction } from "@/lib/exitWatch/__fixtures__/sale";
import { ORDER_FRESH_MS, SELECTION_TTL_MS } from "@/lib/exitWatch/sale";
import { createSelection, transactionParts } from "@/lib/exitWatch/saleServer";
import type { ExitCheck } from "@/lib/exitWatch/types";
import type { SwapPreview } from "@/lib/trade";

const UNSIGNED = wireTransaction({ feePayer: WALLET });
const SIGNATURE = fakeSignature();
const SIGNED = wireTransaction({ feePayer: WALLET, signature: SIGNATURE.bytes });
const MESSAGE_DIGEST = createHash("sha256").update(Buffer.from(UNSIGNED, "base64").subarray(65)).digest("hex");

const post = (url: string, body: unknown) => new Request(`https://elyra.test${url}`, { method: "POST", body: JSON.stringify(body) });
const build = async (body: unknown) => buildRoute(post("/api/swap/build", body));
const submit = async (body: unknown) => submitRoute(post("/api/swap/submit", body));

/** The swap dialog's request for 250 WIF into USDC. */
const sale = (extra: Record<string, unknown> = {}) => ({ fromSymbol: "WIF", toSymbol: "USDC", amount: "250", acknowledgeUnverified: false, confirmEligible: false, ...extra });

/** Jupiter's order for the session's wallet, as previewSwap returns it. */
function preview(over: Partial<NonNullable<SwapPreview["order"]>> = {}, extra: Partial<SwapPreview> = {}): SwapPreview {
  return {
    action: { id: "req-1", kind: "swap", summary: "Swap 250 WIF to 246.5 USDC", fields: [], readiness: "ready", reason: null, warnings: [], preparedAt: new Date().toISOString() } as unknown as SwapPreview["action"],
    note: "Nothing has been sent — confirm in Elyra to sign it.",
    unsignedTransaction: UNSIGNED,
    quoteRef: "req-1",
    sell: { mint: WIF, amount: "250000000" },
    order: {
      inputMint: WIF,
      outputMint: USDC,
      inAmount: "250000000",
      outAmount: "246500000",
      minOutAmount: "245267500",
      slippageBps: 50,
      priceImpactPct: 0.12,
      feeBps: 5,
      feeMint: USDC,
      router: "iris",
      routeLabels: ["Meteora DAMM v2"],
      requestId: "req-1",
      swapMode: "ExactIn",
      networkFees: { signatureLamports: "5000", prioritizationLamports: "100000", rentLamports: "0", totalLamports: "105000", payer: WALLET },
      quotedAt: new Date().toISOString(),
      ...over,
    },
    ...extra,
  };
}

async function select(check: ExitCheck = holdingCheck(), userId = "user-a", owner = WALLET): Promise<string> {
  const made = await createSelection({
    userId,
    owner,
    check,
    digest: "c".repeat(64),
    amount: "250000000",
    outputDecimals: 6,
    deps: { position: async () => holding("1000000000"), reference: async () => null, now: () => Date.now() },
  });
  if (!made.ok) throw new Error(made.error);
  return made.selection.id;
}

beforeEach(() => {
  vi.clearAllMocks();
  state.db = new FakeSupabase();
  state.session = { userId: "user-a", solanaAddress: WALLET, sessionWallet: null, addressesUnresolved: false };
  state.guard.mockResolvedValue({ ok: true });
  state.previewSwap.mockResolvedValue(preview());
  state.execute.mockResolvedValue({ ok: true, data: { signature: SIGNATURE.id }, provider: "jupiter", asOf: new Date().toISOString() });
  state.position.mockResolvedValue(holding("1000000000"));
  state.reference.mockResolvedValue({
    reference: {
      status: "fresh",
      token: { basis: "aggregate", mint: WIF, priceUsd: "0.99", observedAt: new Date().toISOString(), observedBy: "provider", stale: false, reserveUsd: null, volume24hUsd: null, change24hPct: null },
      usdc: { basis: "aggregate", mint: USDC, priceUsd: "1", observedAt: new Date().toISOString(), observedBy: "provider", stale: false, reserveUsd: null, volume24hUsd: null, change24hPct: null },
      reads: [],
      failures: [],
      fetchedAt: new Date().toISOString(),
      url: "",
      error: null,
    },
    input: null,
  });
});

describe("reading a transaction's own bytes", () => {
  it("finds the fee payer, its signature once signed, and one digest for both forms", () => {
    expect(transactionParts(UNSIGNED)).toEqual({ feePayer: WALLET, signature: null, messageDigest: MESSAGE_DIGEST });
    expect(transactionParts(SIGNED)).toEqual({ feePayer: WALLET, signature: SIGNATURE.id, messageDigest: MESSAGE_DIGEST });
    expect(transactionParts(wireTransaction({ feePayer: WALLET, blockhash: 8 }))?.messageDigest).not.toBe(MESSAGE_DIGEST);
    expect(transactionParts("not a transaction")).toBeNull();
  });
});

describe("an ordinary swap", () => {
  it("builds and submits exactly as before, with no Exit Watch record read or written", async () => {
    const built = await build(sale());
    const body = await built.json();
    expect(built.status).toBe(200);
    expect(body).not.toHaveProperty("exitWatch");
    expect(body.quoteRef).toBe("req-1");

    const sent = await submit({ signedTransaction: SIGNED, quoteRef: "req-1" });
    expect(await sent.json()).toEqual({ executed: true, signature: SIGNATURE.id });
    expect(state.execute).toHaveBeenCalledWith({ signedTransaction: SIGNED, quoteRef: "req-1" });
    expect(state.db.queries).toHaveLength(0);
  });
});

describe("/api/swap/build with an Exit Watch selection", () => {
  it("holds the swap to the selection, reads the balance again and records the wallet's order before handing back bytes", async () => {
    const id = await select();
    const response = await build(sale({ exitWatchSelection: id }));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.unsignedTransaction).toBe(UNSIGNED);
    expect(body.exitWatch).toMatchObject({
      linked: true,
      inAmount: "250000000",
      outAmount: "246500000",
      minOutAmount: "245267500",
      feeBps: 5,
      networkFees: { totalLamports: "105000", payer: WALLET },
      benchmark: { status: "fresh", token: { priceUsd: "0.99" } },
    });
    expect(state.position).toHaveBeenCalledWith(WALLET, WIF);

    const [order] = state.db.rows("exit_watch_orders");
    expect(order).toMatchObject({
      id: body.exitWatch.orderId,
      user_id: "user-a",
      selection_id: id,
      owner: WALLET,
      request_id: "req-1",
      in_amount: "250000000",
      out_amount: "246500000",
      min_out_amount: "245267500",
      slippage_bps: 50,
      price_impact_pct: "0.12",
      route_labels: ["Meteora DAMM v2"],
      transaction_digest: MESSAGE_DIGEST,
      status: "previewed",
      signature: null,
    });
    expect(Date.parse(String(order.expires_at)) - Date.parse(String(order.quoted_at))).toBe(ORDER_FRESH_MS);
  });

  it("refuses a changed amount or token without quoting, and records nothing", async () => {
    const id = await select();
    for (const changed of [sale({ amount: "200", exitWatchSelection: id }), sale({ toSymbol: "USDT", exitWatchSelection: id }), sale({ fromSymbol: "BONK", exitWatchSelection: id })]) {
      const response = await build(changed);
      expect(response.status).toBe(409);
      expect((await response.json()).code).toBe("selection_mismatch");
    }
    expect(state.previewSwap).not.toHaveBeenCalled();
    expect(state.db.rows("exit_watch_orders")).toHaveLength(0);
  });

  it("refuses when the wallet can no longer sell the size, and says what it can", async () => {
    const id = await select();
    state.position.mockResolvedValueOnce(holding("100000000"));
    const short = await build(sale({ exitWatchSelection: id }));
    expect(short.status).toBe(409);
    expect(await short.json()).toMatchObject({ code: "balance_changed", available: "100000000" });

    state.position.mockRejectedValueOnce(new Error("rpc timeout"));
    const unread = await build(sale({ exitWatchSelection: id }));
    expect(unread.status).toBe(503);
    expect((await unread.json()).code).toBe("balance_unavailable");

    expect(state.previewSwap).not.toHaveBeenCalled();
    expect(state.db.rows("exit_watch_orders")).toHaveLength(0);
  });

  it("refuses a selection whose check is past its 30 minutes", async () => {
    const id = await select(holdingCheck({ checkedAt: new Date(Date.now() - SELECTION_TTL_MS - 1_000).toISOString() }));
    const response = await build(sale({ exitWatchSelection: id }));
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("stale_selection");
    expect(state.previewSwap).not.toHaveBeenCalled();
  });

  it("answers another account's selection as one that does not exist, and refuses another wallet", async () => {
    const theirs = await select(holdingCheck(), "user-b");
    expect((await build(sale({ exitWatchSelection: theirs }))).status).toBe(404);
    expect((await build(sale({ exitWatchSelection: "not-a-uuid" }))).status).toBe(400);

    const mine = await select(holdingCheck(), "user-a", OTHER_WALLET);
    const response = await build(sale({ exitWatchSelection: mine }));
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("other_wallet");
    expect(state.previewSwap).not.toHaveBeenCalled();
  });

  it("offers nothing to sign when Jupiter's order is not for exactly the selected input", async () => {
    const id = await select();
    for (const order of [preview({ inAmount: "250000001" }), preview({ swapMode: "ExactOut" }), preview({ outputMint: WIF })]) {
      state.previewSwap.mockResolvedValueOnce(order);
      const response = await build(sale({ exitWatchSelection: id }));
      expect(response.status).toBe(502);
      const body = await response.json();
      expect(body.code).toBe("quote_mismatch");
      expect(body).not.toHaveProperty("unsignedTransaction");
    }
    state.previewSwap.mockResolvedValueOnce(preview({}, { unsignedTransaction: wireTransaction({ feePayer: OTHER_WALLET }) }));
    expect((await build(sale({ exitWatchSelection: id }))).status).toBe(502);
    expect(state.db.rows("exit_watch_orders")).toHaveLength(0);
  });

  it("records nothing when the swap guard refuses, and says nothing was linked", async () => {
    const id = await select();
    state.guard.mockResolvedValueOnce({ ok: false, error: "simulated, it would move another token" });
    const body = await (await build(sale({ exitWatchSelection: id }))).json();
    expect(body.unsignedTransaction).toBeNull();
    expect(body.exitWatch).toMatchObject({ linked: false, code: "nothing_to_sign" });
    expect(state.db.rows("exit_watch_orders")).toHaveLength(0);
  });

  it("hands back no bytes when the order cannot be recorded", async () => {
    const id = await select();
    await build(sale({ exitWatchSelection: id }));
    /* The same request id again: the database refuses a second row for it. */
    const response = await build(sale({ exitWatchSelection: id }));
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.code).toBe("unrecorded");
    expect(body).not.toHaveProperty("unsignedTransaction");
  });
});

describe("/api/swap/submit with an Exit Watch order", () => {
  async function linkedOrder(): Promise<string> {
    const body = await (await build(sale({ exitWatchSelection: await select() }))).json();
    return body.exitWatch.orderId as string;
  }

  it("records the signature before sending, then that Jupiter landed it", async () => {
    const orderId = await linkedOrder();
    state.execute.mockImplementationOnce(async () => {
      /* At the moment of sending, the signature is already on record. */
      expect(state.db.rows("exit_watch_orders")[0]).toMatchObject({ status: "submitting", signature: SIGNATURE.id });
      return { ok: true, data: { signature: SIGNATURE.id }, provider: "jupiter", asOf: new Date().toISOString() };
    });
    const response = await submit({ signedTransaction: SIGNED, quoteRef: "req-1", exitWatchOrder: orderId });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ executed: true, signature: SIGNATURE.id, exitWatch: { orderId, signature: SIGNATURE.id, recorded: true } });
    expect(state.execute).toHaveBeenCalledWith({ signedTransaction: SIGNED, quoteRef: "req-1" });
    expect(state.db.rows("exit_watch_orders")[0]).toMatchObject({
      status: "submitted",
      signature: SIGNATURE.id,
      submitted_digest: MESSAGE_DIGEST,
      same_transaction: true,
      submit_error: null,
    });
  });

  it("refuses a stale quote without sending it", async () => {
    const orderId = await linkedOrder();
    const row = state.db.rows("exit_watch_orders")[0] as Record<string, unknown>;
    row.quoted_at = new Date(Date.now() - ORDER_FRESH_MS - 1_000).toISOString();
    const response = await submit({ signedTransaction: SIGNED, quoteRef: "req-1", exitWatchOrder: orderId });
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("stale_quote");
    expect(state.execute).not.toHaveBeenCalled();
    expect(row).toMatchObject({ status: "previewed", signature: null });
  });

  it("refuses bytes for another quote, signed by another wallet, or unsigned", async () => {
    const orderId = await linkedOrder();
    const other = await submit({ signedTransaction: SIGNED, quoteRef: "req-2", exitWatchOrder: orderId });
    expect((await other.json()).code).toBe("order_mismatch");
    const foreign = await submit({ signedTransaction: wireTransaction({ feePayer: OTHER_WALLET, signature: SIGNATURE.bytes }), quoteRef: "req-1", exitWatchOrder: orderId });
    expect((await foreign.json()).code).toBe("other_signer");
    const unsigned = await submit({ signedTransaction: UNSIGNED, quoteRef: "req-1", exitWatchOrder: orderId });
    expect((await unsigned.json()).code).toBe("unsigned");
    expect(state.execute).not.toHaveBeenCalled();
  });

  it("sends an order once, however often or however concurrently it is submitted", async () => {
    const orderId = await linkedOrder();
    const results = await Promise.all([1, 2, 3].map(() => submit({ signedTransaction: SIGNED, quoteRef: "req-1", exitWatchOrder: orderId })));
    expect(results.map((result) => result.status).sort()).toEqual([200, 409, 409]);
    const again = await submit({ signedTransaction: SIGNED, quoteRef: "req-1", exitWatchOrder: orderId });
    expect((await again.json()).code).toBe("already_submitted");
    expect(state.execute).toHaveBeenCalledTimes(1);
  });

  it("links one sale to a selection, even across two orders", async () => {
    const selectionId = await select();
    const first = await (await build(sale({ exitWatchSelection: selectionId }))).json();
    state.previewSwap.mockResolvedValueOnce(preview({ requestId: "req-2" }, { quoteRef: "req-2", unsignedTransaction: wireTransaction({ feePayer: WALLET, blockhash: 9 }) }));
    const second = await (await build(sale({ exitWatchSelection: selectionId }))).json();

    expect((await submit({ signedTransaction: SIGNED, quoteRef: "req-1", exitWatchOrder: first.exitWatch.orderId })).status).toBe(200);
    const signedSecond = wireTransaction({ feePayer: WALLET, blockhash: 9, signature: fakeSignature(3).bytes });
    const refused = await submit({ signedTransaction: signedSecond, quoteRef: "req-2", exitWatchOrder: second.exitWatch.orderId });
    expect(refused.status).toBe(409);
    expect((await refused.json()).code).toBe("selection_used");
    expect(state.execute).toHaveBeenCalledTimes(1);
  });

  it("keeps the signature when Jupiter reports the swap failed", async () => {
    const orderId = await linkedOrder();
    state.execute.mockResolvedValueOnce({ ok: false, provider: "jupiter", asOf: new Date().toISOString(), error: { code: "UPSTREAM_UNAVAILABLE", message: "The swap did not land (code -1).", retryable: true } });
    const response = await submit({ signedTransaction: SIGNED, quoteRef: "req-1", exitWatchOrder: orderId });
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ executed: false, exitWatch: { orderId, signature: SIGNATURE.id, recorded: true } });
    expect(state.db.rows("exit_watch_orders")[0]).toMatchObject({ status: "failed", signature: SIGNATURE.id, submit_error: "The swap did not land (code -1)." });
  });

  it("records that a wallet changed the transaction it was given", async () => {
    const orderId = await linkedOrder();
    const changed = wireTransaction({ feePayer: WALLET, blockhash: 11, signature: SIGNATURE.bytes });
    expect((await submit({ signedTransaction: changed, quoteRef: "req-1", exitWatchOrder: orderId })).status).toBe(200);
    expect(state.db.rows("exit_watch_orders")[0]).toMatchObject({ status: "submitted", same_transaction: false });
  });

  it("answers another account's order as one that does not exist, and never sends it", async () => {
    const orderId = await linkedOrder();
    state.session = { userId: "user-b", solanaAddress: WALLET, sessionWallet: null, addressesUnresolved: false };
    const response = await submit({ signedTransaction: SIGNED, quoteRef: "req-1", exitWatchOrder: orderId });
    expect(response.status).toBe(404);
    expect(state.execute).not.toHaveBeenCalled();
    expect(state.db.rows("exit_watch_orders")[0]).toMatchObject({ status: "previewed", signature: null });
  });

  it("never treats a Sunrise quote as an Exit Watch order", async () => {
    const orderId = await linkedOrder();
    const response = await submit({ signedTransaction: SIGNED, quoteRef: "sunrise:eyJ9", exitWatchOrder: orderId });
    expect(response.status).toBe(409);
    expect(state.execute).not.toHaveBeenCalled();
  });
});
