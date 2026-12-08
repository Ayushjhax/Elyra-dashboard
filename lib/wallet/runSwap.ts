import type { SaleLink } from "@/lib/exitWatch/sale";
import type { PreparedAction } from "@/lib/personalized/types";
import { CANCELLED, signingFailure } from "@/lib/wallet/flows";

/* ---------------------------------------------------------------------------
   One swap, end to end — the website's only path that moves funds.

     1. QUOTE   /api/swap/build asks Jupiter to build an order for the
                session's wallet and returns the unsigned bytes.
     2. SIGN    the caller's signer — Privy, in this browser — signs them.
                The key never leaves the wallet; the server never sees it.
     3. SUBMIT  /api/swap/submit forwards the signed bytes to Jupiter,
                unmodified, and returns the signature.

   Shared by the swap dialog and the Intelligent Portfolios trade dialog, so
   a single swap and each leg of a portfolio are the same code: one quote
   path, one signature, one submit. Neither may grow its own.

   Always quoted fresh. A quote goes stale in about twenty seconds, and an
   RFQ quote (Ondo's tokens, through JupiterZ) sooner, so the bytes signed
   are always the ones built a moment ago.

   A tokenized stock Sunrise lists is quoted by Sunrise and submitted to it
   (lib/sunrise/swap.ts) through these same three steps. Its best route may
   be Sunrise's request-for-quote, which places an order a market maker
   fills after the transaction lands; `order` says so, and the dialog
   follows it through /api/swap/orders.

   A sale reviewed from Exit Watch is this same swap with one more field:
   the request names its selection (`exitWatchSelection`), the build answers
   with the order it recorded (`exitWatch`), and that order's id goes with
   the signed bytes to submit. A swap without it sends exactly what it
   always sent.
--------------------------------------------------------------------------- */

export interface SwapRequest {
  fromSymbol: string;
  toSymbol: string;
  /** Human units of `fromSymbol`, as an exact decimal string. */
  amount: string;
  /** A side named by mint instead — any token, listed or not. Takes precedence over the symbol. */
  fromMint?: string;
  toMint?: string;
  /** The person ticked that they checked an unlisted mint. Without it the server refuses one. */
  acknowledgeUnverified?: boolean;
  /**
   * The person confirmed, for this trade, that they may hold a tokenized
   * stock Sunrise lists (lib/sunrise/eligibility.ts). Sent at build and at
   * submit; without it the server refuses those tokens.
   */
  confirmEligible?: boolean;
  /** An Exit Watch selection this swap sells (lib/exitWatch/sale.ts). The server holds the request to it. */
  exitWatchSelection?: string;
}

/** An order a request-for-quote route placed, which a market maker fills after the transaction lands. */
export interface PlacedOrder {
  status: string;
}

export interface BuiltSwap {
  action?: PreparedAction;
  note?: string;
  unsignedTransaction?: string | null;
  quoteRef?: string | null;
  signer?: string;
  error?: string;
  /** Why a tokenized stock was refused: its region, or a confirmation not yet given (lib/sunrise/eligibility.ts). */
  eligibility?: "region" | "unknown_region" | "unconfirmed";
  /** The server's code for a refusal, when it gave one. */
  code?: string;
  /** What the wallet can spend now, base units, when its balance was the reason. */
  available?: string;
  /** Whether an Exit Watch sale was linked, and the order recorded for it. Only when the request named a selection. */
  exitWatch?: SaleLink;
}

/** What Exit Watch kept of a submitted sale. */
export interface SubmittedSale {
  orderId: string;
  signature: string;
  /** Whether Jupiter's answer was written too; the signature is written before sending either way. */
  recorded: boolean;
}

export type SwapRun =
  | { ok: true; signature: string; built: BuiltSwap; order: PlacedOrder | null; exitWatch?: SubmittedSale }
  | { ok: false; error: string; cancelled: boolean; built: BuiltSwap | null; code?: string };

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

/** Base64 to bytes. Privy signs bytes; Jupiter speaks base64. */
export function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Step one alone: a fresh quote and unsigned bytes, or the reason there are none. */
export async function buildSwap(fetcher: Fetcher, swap: SwapRequest): Promise<BuiltSwap> {
  try {
    const response = await fetcher("/api/swap/build", { method: "POST", body: JSON.stringify(swap) });
    const payload = (await response.json().catch(() => ({}))) as BuiltSwap;
    if (!response.ok) {
      return {
        error: payload.error ?? "That could not be quoted.",
        ...(payload.eligibility === undefined ? {} : { eligibility: payload.eligibility }),
        ...(typeof payload.code === "string" ? { code: payload.code } : {}),
        ...(typeof payload.available === "string" ? { available: payload.available } : {}),
      };
    }
    return payload;
  } catch {
    return { error: "That could not be quoted — the network did not answer." };
  }
}

/**
 * Quotes, signs and submits one swap.
 *
 * `onBuilt` receives the fresh quote before anything is signed, so a dialog
 * can show the numbers the signature is about to commit to.
 */
export async function runSwap(
  fetcher: Fetcher,
  sign: (transaction: Uint8Array) => Promise<Uint8Array>,
  swap: SwapRequest,
  onBuilt?: (built: BuiltSwap) => void,
): Promise<SwapRun> {
  const built = await buildSwap(fetcher, swap);
  if (built.error !== undefined) return { ok: false, error: built.error, cancelled: false, built: null, ...(built.code === undefined ? {} : { code: built.code }) };
  onBuilt?.(built);

  const unsigned = built.unsignedTransaction;
  const quoteRef = built.quoteRef;
  if (typeof unsigned !== "string" || unsigned.length === 0 || typeof quoteRef !== "string") {
    return {
      ok: false,
      error: built.action?.reason ?? "There is nothing to sign for that route.",
      cancelled: false,
      built,
    };
  }

  let signed: Uint8Array;
  try {
    signed = await sign(decodeBase64(unsigned));
  } catch (caught: unknown) {
    /* Closing the wallet's prompt rejects, and that is a decision rather than
       a fault — it reads as "cancelled", not as an error to investigate. */
    const error = signingFailure(caught, "The swap could not be signed.");
    return { ok: false, error, cancelled: error === CANCELLED, built };
  }

  try {
    const response = await fetcher("/api/swap/submit", {
      method: "POST",
      body: JSON.stringify({
        signedTransaction: encodeBase64(signed),
        quoteRef,
        ...(swap.confirmEligible === true ? { confirmEligible: true } : {}),
        ...(built.exitWatch?.linked === true ? { exitWatchOrder: built.exitWatch.orderId } : {}),
      }),
    });
    const payload = (await response.json().catch(() => ({}))) as { signature?: string; error?: string; code?: string; order?: PlacedOrder | null; exitWatch?: SubmittedSale };
    if (!response.ok || typeof payload.signature !== "string") {
      return { ok: false, error: payload.error ?? "The swap did not land.", cancelled: false, built, ...(typeof payload.code === "string" ? { code: payload.code } : {}) };
    }
    return { ok: true, signature: payload.signature, built, order: payload.order ?? null, ...(payload.exitWatch === undefined ? {} : { exitWatch: payload.exitWatch }) };
  } catch {
    /* The signed bytes may still have reached Jupiter. Said plainly, so the
       person checks their wallet before trying again. */
    return {
      ok: false,
      error: "The network dropped before the swap was confirmed. Check your wallet before trying again.",
      cancelled: false,
      built,
    };
  }
}
