import type { ExitCheck, ExitStep, IndicativeQuoteRef, NetworkFees, PriceRead, ReferenceStatus } from "@/lib/exitWatch/types";
import { fromBaseUnits, toBaseUnits } from "@/lib/solana/amount";

/* ---------------------------------------------------------------------------
   Reviewing a sale from an exit check. Pure: shared by the page, the swap
   dialog and the routes.

   The check's quotes are indicative: Jupiter asked with no wallet named,
   nothing signable. Selling a size goes through Elyra's existing swap — the
   dialog, /api/swap/build, the person's signature, /api/swap/submit — which
   checks the wallet's balance again and builds a fresh order for that
   wallet. That order is what the person approves; the check's quote is
   shown beside it as context.

     SELECTION  "Review swap" on a check's row. The server re-reads the
                check it sealed for this account, takes that row's exact
                amount, re-reads the wallet's balance and records the
                selection (exit_watch_selections, immutable).
     ORDER      /api/swap/build, given the selection's id, holds the swap to
                it — the same token, into USDC, the same base units — reads
                the balance again, and records the wallet's order with the
                bytes it hands back to sign (exit_watch_orders).
     SUBMISSION /api/swap/submit, given the order's id, holds the signed
                bytes to it (the same request id, the selection's wallet as
                signer, still fresh), records the signature before sending,
                then what Jupiter answered.

   A swap that names no selection takes the existing path, unchanged.
--------------------------------------------------------------------------- */

/** A selection stays linkable while its check could still be saved: the seal's 30 minutes (lib/exitWatch/seal.ts). */
export const SELECTION_TTL_MS = 30 * 60_000;
/**
 * How long a wallet order may wait between being built and being submitted.
 * A Solana blockhash lives about a minute; an order older than this is not
 * the order the person saw, and is refused before it is sent.
 */
export const ORDER_FRESH_MS = 60_000;

/** CoinGecko's reference as a sale keeps it: the prices used, not every read. */
export interface SaleReference {
  status: ReferenceStatus;
  token: PriceRead | null;
  usdc: PriceRead | null;
  fetchedAt: string | null;
}

/** What "Review swap" recorded, as the page and the swap dialog are given it. */
export interface SaleSelection {
  id: string;
  mint: string;
  native: boolean;
  symbol: string | null;
  verified: boolean;
  decimals: number;
  outputMint: string;
  outputDecimals: number;
  /** The exact size, base units. */
  amount: string;
  amountDecimal: string;
  percents: number[];
  checkedAt: string;
  toleranceBps: string;
  reference: SaleReference;
  /** The check's indicative quote for this size: context, never what is approved. */
  indicative: IndicativeQuoteRef;
  referenceUsd: string | null;
  quotedUsd: string | null;
  shortfallBps: string | null;
  withinTolerance: boolean | null;
  /** What one swap from the wallet could spend when the size was chosen. */
  balance: string;
  balanceAt: string;
  expiresAt: string;
  createdAt: string;
  /**
   * How the swap dialog is filled: the token to sell by the name the swap
   * route resolves it under ("SOL", a listed symbol, else its mint, which
   * the dialog treats as an unlisted token to acknowledge), into USDC, for
   * exactly `amountDecimal`.
   */
  swap: { from: string; to: "USDC"; amount: string };
}

/** The order /api/swap/build recorded for a selection, as the dialog shows it. */
export interface SaleOrder {
  orderId: string;
  inAmount: string;
  outAmount: string;
  minOutAmount: string | null;
  slippageBps: number | null;
  priceImpactPct: string | null;
  feeBps: number | null;
  feeMint: string | null;
  router: string | null;
  routeLabels: string[];
  networkFees: NetworkFees | null;
  quotedAt: string;
  expiresAt: string;
  /** CoinGecko's reference when the order was built, or null when it could not be read. */
  benchmark: SaleReference | null;
}

/**
 * Whether a swap was linked to its Exit Watch selection.
 *
 * Unlinked, the swap is still the ordinary swap — the reason says why
 * Exit Watch will not keep it.
 */
export type SaleLink =
  | ({ linked: true } & SaleOrder)
  | { linked: false; code: "unsupported_route" | "nothing_to_sign"; reason: string };

/** Build refusals that concern only the link: the person may still swap without it. */
export const LINK_REFUSALS = [
  "selection_not_found",
  "stale_selection",
  "selection_mismatch",
  "other_wallet",
  "balance_changed",
  "balance_unavailable",
  "quote_mismatch",
  "unrecorded",
  "unconfigured",
  "unavailable",
] as const;
export type LinkRefusal = (typeof LINK_REFUSALS)[number];

export function isLinkRefusal(code: unknown): code is LinkRefusal {
  return typeof code === "string" && (LINK_REFUSALS as readonly string[]).includes(code);
}

/** A row of a check that can be sold: Jupiter quoted it. Over or within tolerance, the quote is real. */
export function saleable(step: ExitStep): boolean {
  return step.status === "quoted" && step.quote !== null && /^[1-9]\d*$/.test(step.amount);
}

/** The check's row for exactly `amount`, when it can be sold. */
export function saleStep(check: ExitCheck, amount: string): ExitStep | null {
  const step = check.steps.find((candidate) => candidate.amount === amount);
  return step !== undefined && saleable(step) ? step : null;
}

/** The swap dialog's request, as far as a selection is concerned. */
export interface SaleRequest {
  fromSymbol: string;
  toSymbol: string;
  fromMint?: string;
  toMint?: string;
  amount: string;
}

/**
 * Whether the dialog still asks for exactly the selected sale: the same
 * token, into USDC by symbol, for the same base units. Anything else is an
 * ordinary swap the person chose instead, and is not linked.
 */
export function requestMatches(request: SaleRequest, selection: Pick<SaleSelection, "swap" | "amount" | "decimals">): boolean {
  const fromMint = request.fromMint?.trim() ?? "";
  const toMint = request.toMint?.trim() ?? "";
  const from = selection.swap.from;
  const sameFrom = fromMint.length > 0 ? fromMint === from : request.fromSymbol.trim().toUpperCase() === from.toUpperCase();
  const sameTo = toMint.length === 0 && request.toSymbol.trim().toUpperCase() === "USDC";
  return sameFrom && sameTo && toBaseUnits(request.amount, selection.decimals) === selection.amount;
}

/** Base units to the exact decimal the swap dialog is filled with: `250000000, 6` → "250". */
export function exactAmount(amount: string, decimals: number): string {
  return fromBaseUnits(amount, decimals);
}

/** Whether an order built at `quotedAt` may still be submitted at `now`. */
export function orderFresh(quotedAt: string, now: number): boolean {
  const at = Date.parse(quotedAt);
  return Number.isFinite(at) && now - at <= ORDER_FRESH_MS && at <= now + 5_000;
}

/** Whether a selection may still have an order linked to it. */
export function selectionLive(expiresAt: string, now: number): boolean {
  const at = Date.parse(expiresAt);
  return Number.isFinite(at) && now < at;
}
