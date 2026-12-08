import "server-only";

import { WSOL_MINT } from "@/lib/exitWatch/present";
import {
  judge,
  NOT_LANDED_AFTER_MS,
  receiptFigures,
  solOutflows,
  type ReceiptCode,
  type SaleReceipt,
  type TokenMovement,
  type TransactionFacts,
  type Verdict,
} from "@/lib/exitWatch/receipt";
import type { SaleReference } from "@/lib/exitWatch/sale";
import {
  missingTable,
  ORDER_COLUMNS,
  refuse,
  SELECTION_COLUMNS,
  storeRefusal,
  transactionParts,
  UUID,
  type SaleRefusal,
} from "@/lib/exitWatch/saleServer";
import type { IndicativeQuoteRef, NetworkFees } from "@/lib/exitWatch/types";
import {
  getSignatureStatuses,
  getTransactionRecord,
  RpcUnconfiguredError,
  type SignatureStatusInfo,
  type TransactionRecord,
} from "@/lib/solana/rpc";
import { serviceClient } from "@/lib/supabase/server";
import type { ExitWatchOrderRow, ExitWatchReceiptRow, ExitWatchSelectionRow } from "@/lib/supabase/types";

/* ---------------------------------------------------------------------------
   Exit Watch receipts on the server (lib/exitWatch/receipt.ts has the rules;
   0041 the table).

   A receipt is only ever about one order's own signature — the one
   /api/swap/submit read from the signed bytes before sending them. A
   browser may name the signature it was given back, and it must be that
   one; it can never point a receipt at another transaction.

   Each look reads the node's record of the signature (lib/solana/rpc.ts):
   - not there yet: pending, nothing written — unless the order was sent
     long enough ago that its blockhash cannot still be valid and the node
     has no status for it either, which is a settled "did not land";
   - there: judged (`judge`) and written once. A settled receipt is a
     record: a later look reads it back and never asks the chain again, and
     two looks racing write one row (unique on the order and the signature).

   Every query is scoped by user_id; another account's order is answered as
   one that does not exist. Nothing here quotes, signs or sends.
--------------------------------------------------------------------------- */

const RECEIPT_COLUMNS =
  "id, user_id, order_id, selection_id, signature, owner, status, code, input_mint, output_mint, input_debit, output_credit, fee_lamports, rent_lamports, other_sol_lamports, movements, onchain_error, transaction_digest, slot, block_time, checked_at, created_at";

/** A first look right after sending may meet a node a slot or two behind Jupiter: this many reads, this far apart. */
const FRESH_ATTEMPTS = 3;
const FRESH_WINDOW_MS = 2 * 60_000;
const INTERVAL_MS = 1_500;

/** The tick's share: orders sent in the last day still without a receipt, a few per pass. */
const TICK_WINDOW_MS = 24 * 60 * 60_000;
const TICK_SCAN = 25;
const TICK_LIMIT = 4;

export interface ReceiptDeps {
  /** The node's record of a signature, or null when it has none. */
  read: (signature: string) => Promise<TransactionRecord | null>;
  /** The node's status for a signature (its history searched), or null when it knows none. */
  status: (signature: string) => Promise<SignatureStatusInfo | null>;
  now: () => number;
  wait: (ms: number) => Promise<void>;
}

export const liveReceiptDeps: ReceiptDeps = {
  read: getTransactionRecord,
  status: async (signature) => (await getSignatureStatuses([signature])).value[0] ?? null,
  now: () => Date.now(),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/* ---------------------------------------------------------------------------
   From the node's record to the facts a receipt judges
--------------------------------------------------------------------------- */

/** The wallet's view of a landed transaction: its own bytes' identity, its outcome, and what moved for this wallet. */
export function factsFrom(record: TransactionRecord, owner: string): TransactionFacts {
  const parts = record.decodable ? transactionParts(record.wire) : null;

  /* The wallet's token accounts' rent: lamports held beyond any wrapped SOL
     balance, after less before. A missing lamport figure makes the whole SOL
     side unknown rather than guessed. */
  let rent = BigInt(0);
  let solKnown = true;
  for (const account of record.tokenAccounts) {
    if (account.owner !== owner) continue;
    const lamports = record.lamports[account.index];
    if (lamports === undefined || lamports.pre === null || lamports.post === null) {
      solKnown = false;
      continue;
    }
    const wrapped = (amount: string | null) => (account.mint === WSOL_MINT && amount !== null ? BigInt(amount) : BigInt(0));
    rent += BigInt(lamports.post) - wrapped(account.post) - (BigInt(lamports.pre) - wrapped(account.pre));
  }

  const index = record.accountKeys.indexOf(owner);
  const own = index < 0 ? undefined : record.lamports[index];
  const walletLamports =
    solKnown && own !== undefined && own.pre !== null && own.post !== null ? (BigInt(own.post) - BigInt(own.pre)).toString() : null;

  return {
    decodable: record.decodable && parts !== null,
    recorded: record.recorded,
    firstSignature: parts?.signature ?? null,
    digest: parts?.messageDigest ?? null,
    feePayer: parts?.feePayer ?? null,
    signers: record.signers,
    err: record.err,
    slot: record.slot,
    blockTime: record.blockTime === null ? null : new Date(record.blockTime * 1000).toISOString(),
    feeLamports: record.feeLamports,
    walletChanges: record.changes
      .filter((change) => change.owner === owner)
      .map((change) => ({ mint: change.mint, decimals: change.decimals, delta: change.delta })),
    walletLamports,
    rentLamports: rent.toString(),
    solFlows: record.decodable ? solOutflows(record.instructions, owner) : null,
  };
}

/* ---------------------------------------------------------------------------
   The receipt as the page is given it
--------------------------------------------------------------------------- */

type Outcome =
  | { kind: "stored"; row: ExitWatchReceiptRow }
  | { kind: "pending"; code: ReceiptCode | null; checkedAt: string | null };

function receiptView(order: ExitWatchOrderRow, selection: ExitWatchSelectionRow, outcome: Outcome): SaleReceipt {
  const stored = outcome.kind === "stored" ? outcome.row : null;
  const verified = stored?.status === "verified" && stored.output_credit !== null && stored.slot !== null;
  const indicative = selection.indicative as unknown as IndicativeQuoteRef | null;
  return {
    orderId: order.id,
    selectionId: selection.id,
    signature: order.signature ?? "",
    token: { mint: selection.mint, symbol: selection.symbol, native: selection.native, verified: selection.verified, decimals: selection.input_decimals },
    outputDecimals: selection.output_decimals,
    percents: selection.percents,
    submission: order.status === "previewed" ? "submitting" : order.status,
    submittedAt: order.submitted_at,
    status: stored === null ? "pending" : stored.status,
    code: stored === null ? (outcome.kind === "pending" ? outcome.code : null) : (stored.code as ReceiptCode | null),
    checkedAt: stored === null ? (outcome.kind === "pending" ? outcome.checkedAt : null) : stored.checked_at,
    settled: stored !== null,
    slot: stored?.slot ?? null,
    blockTime: stored?.block_time ?? null,
    figures: receiptFigures({
      order: {
        inAmount: order.in_amount,
        outAmount: order.out_amount,
        minOutAmount: order.min_out_amount,
        quotedAt: order.quoted_at,
        router: order.router,
        routeLabels: order.route_labels,
        feeBps: order.fee_bps,
        priceImpactPct: order.price_impact_pct,
        networkFees: (order.network_fees as unknown as NetworkFees | null) ?? null,
        benchmark: (order.benchmark as unknown as SaleReference | null) ?? null,
      },
      inputDecimals: selection.input_decimals,
      outputDecimals: selection.output_decimals,
      fill: verified ? { outputCredit: stored.output_credit ?? "0", blockTime: stored.block_time, slot: stored.slot ?? 0 } : null,
    }),
    /* The SOL side is shown whenever the wallet signed and paid for the
       order's own transaction and it landed — a failed or refused one still
       paid its fee. Never for another transaction or another payer. */
    network:
      stored !== null && stored.fee_lamports !== null && stored.code !== "other_transaction" && stored.code !== "other_signer"
        ? { feeLamports: stored.fee_lamports, rentLamports: stored.rent_lamports, otherSolLamports: stored.other_sol_lamports }
        : null,
    movements: (stored?.movements as unknown as TokenMovement[] | undefined) ?? [],
    indicative:
      indicative === null || typeof indicative.outAmount !== "string"
        ? null
        : { outAmount: indicative.outAmount, quotedAt: indicative.quotedAt, router: indicative.router, checkedAt: selection.checked_at },
  };
}

/* ---------------------------------------------------------------------------
   Looking at the chain
--------------------------------------------------------------------------- */

type ChainLook =
  | { kind: "pending"; code: ReceiptCode }
  | { kind: "settled"; verdict: Verdict; facts: TransactionFacts | null };

async function lookAtChain(order: ExitWatchOrderRow & { signature: string }, native: boolean, deps: ReceiptDeps, attempts: number): Promise<ChainLook> {
  let record: TransactionRecord | null = null;
  for (let attempt = 0; attempt < attempts && record === null; attempt += 1) {
    if (attempt > 0) await deps.wait(INTERVAL_MS);
    try {
      record = await deps.read(order.signature);
    } catch (error: unknown) {
      return { kind: "pending", code: error instanceof RpcUnconfiguredError ? "unconfigured" : "unavailable" };
    }
  }

  if (record === null) {
    let seen: SignatureStatusInfo | null;
    try {
      seen = await deps.status(order.signature);
    } catch {
      return { kind: "pending", code: "unavailable" };
    }
    if (seen !== null) return { kind: "pending", code: "seen" };
    const sentAt = Date.parse(order.submitted_at ?? order.created_at);
    if (Number.isFinite(sentAt) && deps.now() - sentAt >= NOT_LANDED_AFTER_MS) {
      return { kind: "settled", verdict: { status: "failed", code: "not_landed", inputDebit: null, outputCredit: null, otherSolLamports: null }, facts: null };
    }
    return { kind: "pending", code: "not_seen" };
  }

  const facts = factsFrom(record, order.owner);
  const verdict = judge(
    {
      owner: order.owner,
      signature: order.signature,
      transactionDigest: order.transaction_digest,
      inputMint: order.input_mint,
      native,
      inAmount: order.in_amount,
      outputMint: order.output_mint,
    },
    facts,
  );
  return { kind: "settled", verdict, facts };
}

function receiptRow(order: ExitWatchOrderRow & { signature: string }, look: Extract<ChainLook, { kind: "settled" }>, now: number) {
  const { verdict, facts } = look;
  /* Another transaction's movements are not this sale's: kept only when the chain's transaction is the order. */
  const ours = facts !== null && verdict.code !== "other_transaction";
  return {
    user_id: order.user_id,
    order_id: order.id,
    selection_id: order.selection_id,
    signature: order.signature,
    owner: order.owner,
    status: verdict.status,
    code: verdict.code,
    input_mint: order.input_mint,
    output_mint: order.output_mint,
    input_debit: verdict.inputDebit,
    output_credit: verdict.outputCredit,
    fee_lamports: ours && facts.recorded ? facts.feeLamports : null,
    rent_lamports: ours && facts.recorded && facts.walletLamports !== null ? facts.rentLamports : null,
    other_sol_lamports: verdict.otherSolLamports,
    movements: (ours ? facts.walletChanges : []) as unknown as Record<string, unknown>[],
    onchain_error: (ours && facts.err !== null && facts.err !== undefined ? facts.err : null) as Record<string, unknown> | null,
    transaction_digest: facts?.digest ?? null,
    slot: facts?.slot ?? null,
    block_time: facts?.blockTime ?? null,
    checked_at: new Date(now).toISOString(),
  };
}

/* ---------------------------------------------------------------------------
   One order's receipt
--------------------------------------------------------------------------- */

async function loadOrder(userId: string, orderId: string): Promise<{ order: ExitWatchOrderRow; selection: ExitWatchSelectionRow } | SaleRefusal> {
  const client = serviceClient();
  const { data, error } = await client.from("exit_watch_orders").select(ORDER_COLUMNS).eq("user_id", userId).eq("id", orderId).maybeSingle();
  if (error !== null) return storeRefusal(error);
  if (data === null) return refuse(404, "order_not_found", "That Exit Watch sale was not found.");
  const order = data as ExitWatchOrderRow;
  const picked = await client.from("exit_watch_selections").select(SELECTION_COLUMNS).eq("user_id", userId).eq("id", order.selection_id).maybeSingle();
  if (picked.error !== null) return storeRefusal(picked.error);
  if (picked.data === null) return refuse(404, "order_not_found", "That Exit Watch sale was not found.");
  return { order, selection: picked.data as ExitWatchSelectionRow };
}

async function storedReceipt(userId: string, orderId: string): Promise<ExitWatchReceiptRow | null | { error: { code?: string } }> {
  const { data, error } = await serviceClient().from("exit_watch_receipts").select(RECEIPT_COLUMNS).eq("user_id", userId).eq("order_id", orderId).maybeSingle();
  if (error !== null) return { error };
  return (data as ExitWatchReceiptRow | null) ?? null;
}

function isError(value: unknown): value is { error: { code?: string } } {
  return typeof value === "object" && value !== null && "error" in value && !("order_id" in value);
}

/**
 * This account's receipt for one order: the stored one when it is settled,
 * else a fresh look at the chain, written once if it settles. `signature`,
 * when given, must be the order's own.
 */
export async function verifySale(input: {
  userId: string;
  orderId: unknown;
  signature?: unknown;
  /** Reads of an unseen signature before calling it pending; defaults to a few when the sale is fresh. */
  attempts?: number;
  deps?: ReceiptDeps;
}): Promise<{ ok: true; receipt: SaleReceipt } | SaleRefusal> {
  const deps = input.deps ?? liveReceiptDeps;
  if (typeof input.orderId !== "string" || !UUID.test(input.orderId)) return refuse(400, "order_not_found", "That Exit Watch sale could not be read.");

  const loaded = await loadOrder(input.userId, input.orderId);
  if ("ok" in loaded) return loaded;
  const { order, selection } = loaded;
  const signature = order.signature;
  if (signature === null) return refuse(409, "not_submitted", "This order was never sent, so there is no transaction to check.");
  if (input.signature !== undefined && input.signature !== signature) {
    return refuse(409, "unrelated_signature", "That signature is not the one Exit Watch recorded for this sale, so it was not checked.");
  }

  const existing = await storedReceipt(input.userId, order.id);
  if (isError(existing)) return storeRefusal(existing.error);
  if (existing !== null) return { ok: true, receipt: receiptView(order, selection, { kind: "stored", row: existing }) };

  const now = deps.now();
  const sentAt = Date.parse(order.submitted_at ?? order.created_at);
  const attempts = input.attempts ?? (Number.isFinite(sentAt) && now - sentAt < FRESH_WINDOW_MS ? FRESH_ATTEMPTS : 1);
  const signed = { ...order, signature };
  const look = await lookAtChain(signed, selection.native, deps, Math.max(1, attempts));
  if (look.kind === "pending") {
    return { ok: true, receipt: receiptView(order, selection, { kind: "pending", code: look.code, checkedAt: new Date(deps.now()).toISOString() }) };
  }

  const row = receiptRow(signed, look, deps.now());
  const { data, error } = await serviceClient().from("exit_watch_receipts").insert(row).select(RECEIPT_COLUMNS).single();
  if (error !== null || data === null) {
    if (error !== null && missingTable(error)) return storeRefusal(error);
    /* Another look settled it first: read that one back. */
    if (error !== null && error.code === "23505") {
      const winner = await storedReceipt(input.userId, order.id);
      if (!isError(winner) && winner !== null) return { ok: true, receipt: receiptView(order, selection, { kind: "stored", row: winner }) };
    }
    return refuse(503, "unrecorded", "Exit Watch read the transaction but could not save its receipt. Try again.");
  }
  return { ok: true, receipt: receiptView(order, selection, { kind: "stored", row: data as ExitWatchReceiptRow }) };
}

/* ---------------------------------------------------------------------------
   Every sale of an account
--------------------------------------------------------------------------- */

const LIST_LIMIT = 50;

/** This account's sales from Exit Watch, newest first: each sent order with its receipt, or pending (not checked here). */
export async function listSales(userId: string): Promise<{ ok: true; receipts: SaleReceipt[] } | SaleRefusal> {
  const client = serviceClient();
  const orders = await client
    .from("exit_watch_orders")
    .select(ORDER_COLUMNS)
    .eq("user_id", userId)
    .not("signature", "is", null)
    .order("submitted_at", { ascending: false })
    .limit(LIST_LIMIT);
  if (orders.error !== null) return storeRefusal(orders.error);
  const rows = (orders.data ?? []) as ExitWatchOrderRow[];
  if (rows.length === 0) return { ok: true, receipts: [] };

  const selections = await client
    .from("exit_watch_selections")
    .select(SELECTION_COLUMNS)
    .eq("user_id", userId)
    .in("id", [...new Set(rows.map((row) => row.selection_id))]);
  if (selections.error !== null) return storeRefusal(selections.error);
  const receipts = await client
    .from("exit_watch_receipts")
    .select(RECEIPT_COLUMNS)
    .eq("user_id", userId)
    .in("order_id", rows.map((row) => row.id));
  if (receipts.error !== null) return storeRefusal(receipts.error);

  const selectionById = new Map(((selections.data ?? []) as ExitWatchSelectionRow[]).map((row) => [row.id, row]));
  const receiptByOrder = new Map(((receipts.data ?? []) as ExitWatchReceiptRow[]).map((row) => [row.order_id, row]));
  const views: SaleReceipt[] = [];
  for (const order of rows) {
    const selection = selectionById.get(order.selection_id);
    if (selection === undefined) continue;
    const stored = receiptByOrder.get(order.id);
    views.push(receiptView(order, selection, stored === undefined ? { kind: "pending", code: null, checkedAt: null } : { kind: "stored", row: stored }));
  }
  return { ok: true, receipts: views };
}

/* ---------------------------------------------------------------------------
   The five-minute tick: a few unsettled sales per pass
--------------------------------------------------------------------------- */

export interface ReceiptPass {
  looked: number;
  settled: number;
  pending: number;
  skipped?: "unconfigured";
  error?: string;
}

/**
 * Settles receipts nobody opened: orders sent in the last day with no
 * receipt yet, a few per pass, one read each. The same `verifySale` a
 * person's own look uses, so a receipt is written once whoever gets there.
 */
export async function runExitWatchReceipts(input: { deps?: ReceiptDeps; limit?: number } = {}): Promise<ReceiptPass> {
  const deps = input.deps ?? liveReceiptDeps;
  const client = serviceClient();
  const since = new Date(deps.now() - TICK_WINDOW_MS).toISOString();
  const orders = await client
    .from("exit_watch_orders")
    .select("id, user_id, submitted_at")
    .not("signature", "is", null)
    .gte("submitted_at", since)
    .order("submitted_at", { ascending: true })
    .limit(TICK_SCAN);
  if (orders.error !== null) {
    return missingTable(orders.error) ? { looked: 0, settled: 0, pending: 0, skipped: "unconfigured" } : { looked: 0, settled: 0, pending: 0, error: "Orders could not be read." };
  }
  const candidates = (orders.data ?? []) as Array<{ id: string; user_id: string }>;
  if (candidates.length === 0) return { looked: 0, settled: 0, pending: 0 };

  const receipts = await client.from("exit_watch_receipts").select("order_id").in("order_id", candidates.map((row) => row.id));
  if (receipts.error !== null) {
    return missingTable(receipts.error) ? { looked: 0, settled: 0, pending: 0, skipped: "unconfigured" } : { looked: 0, settled: 0, pending: 0, error: "Receipts could not be read." };
  }
  const done = new Set(((receipts.data ?? []) as Array<{ order_id: string }>).map((row) => row.order_id));

  const pass: ReceiptPass = { looked: 0, settled: 0, pending: 0 };
  for (const order of candidates.filter((row) => !done.has(row.id)).slice(0, input.limit ?? TICK_LIMIT)) {
    pass.looked += 1;
    const result = await verifySale({ userId: order.user_id, orderId: order.id, attempts: 1, deps });
    if (result.ok && result.receipt.settled) pass.settled += 1;
    else pass.pending += 1;
  }
  return pass;
}
