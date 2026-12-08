import "server-only";

import { createHash } from "node:crypto";
import { getBase58Decoder, getBase64Encoder, getTransactionDecoder } from "@solana/kit";
import { holdingPosition, liveDeps, readReference, type PositionError } from "@/lib/exitWatch/check";
import {
  exactAmount,
  ORDER_FRESH_MS,
  orderFresh,
  saleStep,
  selectionLive,
  SELECTION_TTL_MS,
  type SaleLink,
  type SaleReference,
  type SaleSelection,
} from "@/lib/exitWatch/sale";
import type { ExitCheck, ExitPosition, ExitReference, IndicativeQuoteRef, NetworkFees } from "@/lib/exitWatch/types";
import { toBaseUnits } from "@/lib/solana/amount";
import { serviceClient } from "@/lib/supabase/server";
import type { ExitWatchOrderRow, ExitWatchSelectionRow } from "@/lib/supabase/types";
import { assetByMint, type SwapPreview } from "@/lib/trade";

/* ---------------------------------------------------------------------------
   Exit Watch sales on the server: the selection, the wallet order and the
   submission (lib/exitWatch/sale.ts has the shape; 0040 the tables).

   Every query is scoped by user_id — the service-role client bypasses RLS —
   and another account's row is answered exactly as one that does not
   exist. The rows are records: a selection is never updated, an order only
   moves previewed → submitting → submitted | failed, once, by
   compare-and-set (and the database's trigger refuses anything else).

   Nothing here quotes, signs or sends. The build and submit routes keep
   doing that, and call in here only when a request names a selection or an
   order; a request that does not never reaches this file.
--------------------------------------------------------------------------- */

export type SaleStoreFailure = "unconfigured" | "unavailable";

export const SELECTION_COLUMNS =
  "id, user_id, chain, owner, mint, native, symbol, verified, input_decimals, output_mint, output_decimals, amount, percents, check_digest, checked_at, tolerance_bps, reference, indicative, reference_usd, quoted_usd, shortfall_bps, within_tolerance, balance, balance_at, expires_at, created_at";

export const ORDER_COLUMNS =
  "id, user_id, selection_id, owner, input_mint, output_mint, in_amount, out_amount, min_out_amount, slippage_bps, price_impact_pct, fee_bps, fee_mint, router, route_labels, network_fees, request_id, quoted_at, expires_at, transaction_digest, benchmark, status, signature, submitted_at, submitted_digest, same_transaction, outcome_at, submit_error, created_at";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function missingTable(error: { code?: string }): boolean {
  return error.code === "42P01" || error.code === "PGRST205";
}

/** A refusal, with the status and the words the route answers with. */
export interface SaleRefusal {
  ok: false;
  status: number;
  code: string;
  error: string;
  /** What the wallet can spend now, base units, when the balance is the reason. */
  available?: string;
}

export function refuse(status: number, code: string, error: string, extra: { available?: string } = {}): SaleRefusal {
  return { ok: false, status, code, error, ...extra };
}

export function storeRefusal(error: { code?: string }): SaleRefusal {
  return missingTable(error)
    ? refuse(503, "unconfigured", "Exit Watch sales are not set up on this server yet.")
    : refuse(503, "unavailable", "Exit Watch could not reach its records. Try again shortly.");
}

/** How the swap route names the token to sell: "SOL", a listed symbol, else the mint. */
export function swapName(row: Pick<ExitWatchSelectionRow, "mint" | "native">): string {
  if (row.native) return "SOL";
  return assetByMint(row.mint)?.symbol ?? row.mint;
}

export function referenceOf(reference: ExitReference): SaleReference {
  return { status: reference.status, token: reference.token, usdc: reference.usdc, fetchedAt: reference.fetchedAt };
}

export function selectionFrom(row: ExitWatchSelectionRow): SaleSelection {
  const amountDecimal = exactAmount(row.amount, row.input_decimals);
  return {
    id: row.id,
    mint: row.mint,
    native: row.native,
    symbol: row.symbol,
    verified: row.verified,
    decimals: row.input_decimals,
    outputMint: row.output_mint,
    outputDecimals: row.output_decimals,
    amount: row.amount,
    amountDecimal,
    percents: row.percents,
    checkedAt: row.checked_at,
    toleranceBps: row.tolerance_bps,
    reference: row.reference as unknown as SaleReference,
    indicative: row.indicative as unknown as IndicativeQuoteRef,
    referenceUsd: row.reference_usd,
    quotedUsd: row.quoted_usd,
    shortfallBps: row.shortfall_bps,
    withinTolerance: row.within_tolerance,
    balance: row.balance,
    balanceAt: row.balance_at,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    swap: { from: swapName(row), to: "USDC", amount: amountDecimal },
  };
}

function linkFrom(row: ExitWatchOrderRow): SaleLink {
  return {
    linked: true,
    orderId: row.id,
    inAmount: row.in_amount,
    outAmount: row.out_amount,
    minOutAmount: row.min_out_amount,
    slippageBps: row.slippage_bps,
    priceImpactPct: row.price_impact_pct,
    feeBps: row.fee_bps,
    feeMint: row.fee_mint,
    router: row.router,
    routeLabels: row.route_labels,
    networkFees: (row.network_fees as unknown as NetworkFees | null) ?? null,
    quotedAt: row.quoted_at,
    expiresAt: row.expires_at,
    benchmark: (row.benchmark as unknown as SaleReference | null) ?? null,
  };
}

/* ---------------------------------------------------------------------------
   Reading a transaction's own bytes: never changed, only read
--------------------------------------------------------------------------- */

export interface TransactionParts {
  /** The first signer: the fee payer, whose signature is the transaction's id. */
  feePayer: string;
  /** That signature, base58 — null while the bytes are unsigned. */
  signature: string | null;
  /** SHA-256 of the message the signatures sign, hex. Equal for the unsigned and signed forms of one transaction. */
  messageDigest: string;
}

/** The parts of a base64 wire transaction, or null when it is not one. */
export function transactionParts(base64: string): TransactionParts | null {
  try {
    const decoded = getTransactionDecoder().decode(getBase64Encoder().encode(base64));
    const first = Object.entries(decoded.signatures)[0];
    if (first === undefined) return null;
    const [feePayer, bytes] = first;
    const signed = bytes !== null && bytes !== undefined && bytes.some((byte) => byte !== 0);
    return {
      feePayer,
      signature: signed ? getBase58Decoder().decode(bytes) : null,
      messageDigest: createHash("sha256").update(Uint8Array.from(decoded.messageBytes)).digest("hex"),
    };
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------------------
   The selection: "Review swap" on a check's row
--------------------------------------------------------------------------- */

export interface SaleDeps {
  /** The wallet's position now, sized to what one swap can spend (lib/exitWatch/check.ts). */
  position: (owner: string, mint: string) => Promise<ExitPosition | PositionError>;
  /** CoinGecko's reference now, or null when it cannot be read. */
  reference: (mint: string) => Promise<SaleReference | null>;
  now: () => number;
}

export const liveSaleDeps: SaleDeps = {
  position: (owner, mint) => holdingPosition(owner, mint),
  reference: async (mint) => {
    try {
      return referenceOf((await readReference(mint, liveDeps)).reference);
    } catch {
      return null;
    }
  },
  now: () => Date.now(),
};

function positionKey(position: Pick<ExitPosition, "native" | "mint">): string {
  return position.native ? "SOL" : position.mint;
}

/** The balance, held to the size: a refusal when the wallet can no longer sell it. */
function balanceRefusal(position: ExitPosition | PositionError, amount: string, decimals: number): SaleRefusal | null {
  if ("code" in position) {
    return position.code === "not_held"
      ? refuse(409, "balance_changed", "This wallet no longer holds this token.", { available: "0" })
      : refuse(400, position.code, position.message);
  }
  if (position.decimals !== decimals) return refuse(409, "balance_changed", "This token's balance could not be matched to the check.", { available: "0" });
  if (BigInt(amount) > BigInt(position.amount)) {
    return refuse(409, "balance_changed", "This wallet can no longer sell this size in one swap.", { available: position.amount });
  }
  return null;
}

/**
 * Records "Review swap" for one row of a check this server sealed for this
 * account: the row's exact amount, the wallet's balance read again now.
 */
export async function createSelection(input: {
  userId: string;
  owner: string;
  check: ExitCheck;
  digest: string;
  amount: string;
  outputDecimals: number;
  deps?: SaleDeps;
}): Promise<{ ok: true; selection: SaleSelection } | SaleRefusal> {
  const deps = input.deps ?? liveSaleDeps;
  const { check } = input;
  if (check.position.kind !== "holding") {
    return refuse(403, "sample", "Sample quantities are read-only. Check a holding in your wallet to review a sale.");
  }
  const step = saleStep(check, input.amount);
  if (step === null || step.quote === null) {
    return refuse(400, "not_saleable", "Only a size Jupiter quoted in this check can be reviewed for sale.");
  }

  let position: ExitPosition | PositionError;
  try {
    position = await deps.position(input.owner, positionKey(check.position));
  } catch {
    return refuse(503, "balance_unavailable", "Your wallet's balance could not be read just now, so nothing was set up. Try again shortly.");
  }
  const short = balanceRefusal(position, step.amount, check.position.decimals);
  if (short !== null) return short;
  const held = position as ExitPosition;

  const now = deps.now();
  const row = {
    user_id: input.userId,
    chain: "solana" as const,
    owner: input.owner,
    mint: check.position.mint,
    native: check.position.native,
    symbol: check.position.symbol,
    verified: check.position.verified,
    input_decimals: check.position.decimals,
    output_mint: check.output.mint,
    output_decimals: input.outputDecimals,
    amount: step.amount,
    percents: step.percents,
    check_digest: input.digest,
    checked_at: check.checkedAt,
    tolerance_bps: check.tolerance.bps,
    reference: referenceOf(check.reference) as unknown as Record<string, unknown>,
    indicative: step.quote as unknown as Record<string, unknown>,
    reference_usd: step.referenceUsd,
    quoted_usd: step.quotedUsd,
    shortfall_bps: step.shortfallBps,
    within_tolerance: step.withinTolerance,
    balance: held.amount,
    balance_at: held.balanceReadAt ?? new Date(now).toISOString(),
    expires_at: new Date(Date.parse(check.checkedAt) + SELECTION_TTL_MS).toISOString(),
    created_at: new Date(now).toISOString(),
  };
  const { data, error } = await serviceClient().from("exit_watch_selections").insert(row).select(SELECTION_COLUMNS).single();
  if (error !== null || data === null) return storeRefusal(error ?? {});
  return { ok: true, selection: selectionFrom(data as ExitWatchSelectionRow) };
}

/* ---------------------------------------------------------------------------
   The order: /api/swap/build with a selection
--------------------------------------------------------------------------- */

export type BuildLink =
  | { ok: true; linked: true; selection: ExitWatchSelectionRow; benchmark: SaleReference | null }
  | { ok: true; linked: false; link: SaleLink }
  | SaleRefusal;

/**
 * Holds a swap request to the selection it names, before anything is quoted:
 * still live, the session's wallet, the selected token into USDC for the
 * selected base units, and a balance that still covers it.
 */
export async function linkForBuild(input: {
  userId: string | null;
  owner: string | null;
  selectionId: unknown;
  /** The token the request sells, resolved as the swap route resolves it. */
  fromMint: string | null;
  toMint: string | null;
  amountText: string;
  /** Sunrise quotes a stock across its own routes, which Exit Watch does not record. */
  sunriseRoute: boolean;
  deps?: SaleDeps;
}): Promise<BuildLink> {
  const deps = input.deps ?? liveSaleDeps;
  if (typeof input.selectionId !== "string" || !UUID.test(input.selectionId)) {
    return refuse(400, "selection_not_found", "That Exit Watch selection could not be read.");
  }
  if (input.userId === null) return refuse(503, "unavailable", "Your account could not be read just now, so this sale could not be linked.");
  if (input.owner === null) return refuse(400, "no_wallet", "No Solana wallet is connected to your account.");

  const { data, error } = await serviceClient()
    .from("exit_watch_selections")
    .select(SELECTION_COLUMNS)
    .eq("user_id", input.userId)
    .eq("id", input.selectionId)
    .maybeSingle();
  if (error !== null) return storeRefusal(error);
  if (data === null) return refuse(404, "selection_not_found", "That Exit Watch selection was not found.");
  const selection = data as ExitWatchSelectionRow;

  if (!selectionLive(selection.expires_at, deps.now())) {
    return refuse(409, "stale_selection", "The check behind this sale is more than 30 minutes old. Run it again to review a sale.");
  }
  if (selection.owner !== input.owner) {
    return refuse(409, "other_wallet", "This sale was chosen for a different wallet than the one signed in.");
  }
  if (
    input.fromMint !== selection.mint ||
    input.toMint !== selection.output_mint ||
    toBaseUnits(input.amountText, selection.input_decimals) !== selection.amount
  ) {
    return refuse(409, "selection_mismatch", "This swap is no longer the size you checked, so it was not linked to Exit Watch.");
  }
  if (input.sunriseRoute) {
    return {
      ok: true,
      linked: false,
      link: { linked: false, code: "unsupported_route", reason: "Sunrise quotes this token across its own routes, which Exit Watch cannot record. The swap works as usual." },
    };
  }

  const [position, benchmark] = await Promise.all([
    deps.position(selection.owner, positionKey(selection)).catch(() => null),
    deps.reference(selection.mint),
  ]);
  if (position === null) {
    return refuse(503, "balance_unavailable", "Your wallet's balance could not be read just now, so nothing was quoted. Try again shortly.");
  }
  const short = balanceRefusal(position, selection.amount, selection.input_decimals);
  if (short !== null) return short;
  return { ok: true, linked: true, selection, benchmark };
}

/**
 * Records the signable order built for a selection, before its bytes go to
 * the wallet. The order must be for exactly the selection: its token, into
 * its output, for its base units, with the input fixed.
 */
export async function recordOrder(input: {
  userId: string;
  selection: ExitWatchSelectionRow;
  benchmark: SaleReference | null;
  preview: SwapPreview;
  now: number;
}): Promise<{ ok: true; link: SaleLink } | SaleRefusal> {
  const { selection, preview } = input;
  const order = preview.order;
  const unsigned = preview.unsignedTransaction;
  if (order === undefined || unsigned === undefined) {
    return { ok: true, link: { linked: false, code: "nothing_to_sign", reason: "There is nothing to sign for this quote, so nothing was linked." } };
  }
  if (
    order.inputMint !== selection.mint ||
    order.outputMint !== selection.output_mint ||
    order.inAmount !== selection.amount ||
    preview.sell?.amount !== selection.amount ||
    (order.swapMode !== null && order.swapMode !== "ExactIn") ||
    !/^\d+$/.test(order.outAmount) ||
    (order.minOutAmount !== null && !/^\d+$/.test(order.minOutAmount))
  ) {
    return refuse(502, "quote_mismatch", "Jupiter's order was not for exactly this size into USDC, so nothing was offered to sign.");
  }
  const parts = transactionParts(unsigned);
  if (parts === null || parts.feePayer !== selection.owner) {
    return refuse(502, "quote_mismatch", "Jupiter's transaction could not be matched to your wallet, so nothing was offered to sign.");
  }

  const quotedAt = Number.isFinite(Date.parse(order.quotedAt)) ? order.quotedAt : new Date(input.now).toISOString();
  const row = {
    user_id: input.userId,
    selection_id: selection.id,
    owner: selection.owner,
    input_mint: order.inputMint,
    output_mint: order.outputMint,
    in_amount: order.inAmount,
    out_amount: order.outAmount,
    min_out_amount: order.minOutAmount,
    slippage_bps: order.slippageBps !== null && Number.isInteger(order.slippageBps) ? order.slippageBps : null,
    price_impact_pct: order.priceImpactPct === null || !Number.isFinite(order.priceImpactPct) ? null : String(order.priceImpactPct),
    fee_bps: order.feeBps,
    fee_mint: order.feeMint,
    router: order.router,
    route_labels: order.routeLabels,
    network_fees: order.networkFees as unknown as Record<string, unknown> | null,
    request_id: order.requestId,
    quoted_at: quotedAt,
    expires_at: new Date(Date.parse(quotedAt) + ORDER_FRESH_MS).toISOString(),
    transaction_digest: parts.messageDigest,
    benchmark: input.benchmark as unknown as Record<string, unknown> | null,
    status: "previewed" as const,
    signature: null,
    submitted_at: null,
    submitted_digest: null,
    same_transaction: null,
    outcome_at: null,
    submit_error: null,
    created_at: new Date(input.now).toISOString(),
  };
  const { data, error } = await serviceClient().from("exit_watch_orders").insert(row).select(ORDER_COLUMNS).single();
  if (error !== null || data === null) {
    if (error !== null && missingTable(error)) return storeRefusal(error);
    return refuse(503, "unrecorded", "Exit Watch could not record this order, so nothing was offered to sign. Try again.");
  }
  return { ok: true, link: linkFrom(data as ExitWatchOrderRow) };
}

/* ---------------------------------------------------------------------------
   The submission: /api/swap/submit with an order
--------------------------------------------------------------------------- */

export interface ClaimedSale {
  ok: true;
  orderId: string;
  signature: string;
}

/**
 * Claims an order for submission: this account's, built for these exact
 * signed bytes (its request id, the selection's wallet as signer), still
 * fresh, never claimed before. The signature is read from the bytes and
 * written before anything is sent.
 */
export async function claimSubmission(input: {
  userId: string | null;
  owner: string | null;
  orderId: unknown;
  quoteRef: string;
  signedTransaction: string;
  now: number;
}): Promise<ClaimedSale | SaleRefusal> {
  if (typeof input.orderId !== "string" || !UUID.test(input.orderId)) return refuse(400, "order_not_found", "That Exit Watch order could not be read.");
  if (input.userId === null) return refuse(503, "unavailable", "Your account could not be read just now, so nothing was sent.");

  const client = serviceClient();
  const { data, error } = await client.from("exit_watch_orders").select(ORDER_COLUMNS).eq("user_id", input.userId).eq("id", input.orderId).maybeSingle();
  if (error !== null) return storeRefusal(error);
  if (data === null) return refuse(404, "order_not_found", "That Exit Watch order was not found, so nothing was sent.");
  const order = data as ExitWatchOrderRow;

  if (order.request_id !== input.quoteRef) return refuse(409, "order_mismatch", "These signed bytes are for a different quote than the one recorded, so nothing was sent.");
  if (input.owner === null || order.owner !== input.owner) return refuse(409, "other_wallet", "This order was built for a different wallet than the one signed in, so nothing was sent.");
  if (order.status !== "previewed") return refuse(409, "already_submitted", "This order was already sent. Check your wallet before trying again.");
  if (!orderFresh(order.quoted_at, input.now)) {
    return refuse(409, "stale_quote", "This quote is more than a minute old, so it was not sent. Get a fresh quote and sign again.");
  }
  const parts = transactionParts(input.signedTransaction);
  if (parts === null) return refuse(400, "unreadable_transaction", "The signed transaction could not be read, so nothing was sent.");
  if (parts.feePayer !== order.owner) return refuse(409, "other_signer", "The transaction is not signed by the wallet the order was built for, so nothing was sent.");
  if (parts.signature === null) return refuse(400, "unsigned", "The transaction carries no signature, so nothing was sent.");

  const at = new Date(input.now).toISOString();
  const { data: claimed, error: claimError } = await client
    .from("exit_watch_orders")
    .update({
      status: "submitting",
      signature: parts.signature,
      submitted_at: at,
      submitted_digest: parts.messageDigest,
      same_transaction: parts.messageDigest === order.transaction_digest,
    })
    .eq("user_id", input.userId)
    .eq("id", order.id)
    .eq("status", "previewed")
    .is("signature", null)
    .select("id");
  if (claimError !== null) {
    if (claimError.code === "23505") {
      return refuse(409, "selection_used", "A sale from this check is already in flight or landed. Check your wallet before trying again.");
    }
    return refuse(503, "unrecorded", "Exit Watch could not record this sale, so nothing was sent. Try again.");
  }
  if (!Array.isArray(claimed) || claimed.length === 0) return refuse(409, "already_submitted", "This order was already sent. Check your wallet before trying again.");
  return { ok: true, orderId: order.id, signature: parts.signature };
}

/** Records what Jupiter answered for a claimed order. Returns whether it was written. */
export async function settleSubmission(input: {
  userId: string;
  claim: ClaimedSale;
  outcome: { ok: true; signature: string } | { ok: false; error: string };
  now: number;
}): Promise<boolean> {
  const note =
    input.outcome.ok
      ? input.outcome.signature === input.claim.signature
        ? null
        : `Jupiter reported signature ${input.outcome.signature}.`.slice(0, 300)
      : input.outcome.error.slice(0, 300);
  const { data, error } = await serviceClient()
    .from("exit_watch_orders")
    .update({ status: input.outcome.ok ? "submitted" : "failed", outcome_at: new Date(input.now).toISOString(), submit_error: note })
    .eq("user_id", input.userId)
    .eq("id", input.claim.orderId)
    .eq("status", "submitting")
    .select("id");
  return error === null && Array.isArray(data) && data.length === 1;
}
