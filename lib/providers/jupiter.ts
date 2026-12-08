import "server-only";

import { cached, providerFetch } from "@/lib/providers/http";
import {
  fail,
  ok,
  type DataCapability,
  type PriceQuote,
  type ProviderAdapter,
  type SwapQuote,
  type ToolResult,
} from "@/lib/providers/types";

/* ---------------------------------------------------------------------------
   Jupiter — Solana pricing and swap routing.

   ── What changed, and why it mattered ──────────────────────────────────

   `lib/solana/tokens.ts` calls `lite-api.jup.ag`, the keyless public tier,
   while `JUPITER_API_KEY` sat configured and unused. That is not a style
   point: the free tier is rate-limited hard enough that a portfolio read
   fanning out across a wallet's mints will start dropping prices under any
   real load, and a dropped price becomes an uncounted holding.

   This adapter uses the authenticated gateway:

     https://api.jup.ag  with  x-api-key

   Verified against the live API while writing this: `price/v3` returns
   `usdPrice`, `priceChange24h`, `decimals` and `liquidity` — strictly more
   than the lite tier, and the 24h change is the figure the portfolio layer
   currently has to source separately.

   The key is read from the environment on every call and never logged,
   never sent to a model, and never placed in a URL — it goes in a header, so
   it cannot end up in an upstream's request log or an error page echo.

   `lib/solana/tokens.ts` is deliberately NOT modified here. It is the token
   metadata path the wallet read depends on, it works, and swapping it under
   a live portfolio surface is a separate change with its own testing.
--------------------------------------------------------------------------- */

const GATEWAY = "https://api.jup.ag";

/** Prices move constantly; this is the shortest TTL that still saves calls. */
const PRICE_TTL_MS = 10_000;

function apiKey(): string | undefined {
  const raw = process.env.JUPITER_API_KEY?.trim();
  return raw !== undefined && raw.length > 0 ? raw : undefined;
}

function headers(): Record<string, string> {
  const key = apiKey();
  /* Without a key the gateway still answers some routes at a lower limit, so
     the header is omitted rather than the call refused. */
  return key === undefined ? {} : { "x-api-key": key };
}

export const jupiterProvider: ProviderAdapter = {
  id: "jupiter",
  capabilities: ["solana_price", "swap_quote"] as const satisfies readonly DataCapability[],
  configured: () => apiKey() !== undefined,
};

/* ---------------------------------------------------------------------------
   One token's listing — for the Asset Passport
--------------------------------------------------------------------------- */

/** What Jupiter's token index says about one mint. Every field is Jupiter's claim, not the chain's. */
export interface TokenListing {
  mint: string;
  name: string | null;
  symbol: string | null;
  icon: string | null;
  verified: boolean;
  /** Jupiter's own tags, e.g. "rwa", "stocks", "token-2022". */
  tags: string[];
  holderCount: number | null;
  /** When Jupiter last updated the listing, ISO. */
  updatedAt: string | null;
}

interface SearchEntry {
  id?: string;
  name?: string;
  symbol?: string;
  icon?: string | null;
  isVerified?: boolean;
  tags?: unknown;
  holderCount?: number;
  updatedAt?: string;
}

const LISTING_TTL_MS = 10 * 60_000;

/**
 * Jupiter's listing for exactly `mint`, or NOT_FOUND.
 *
 * Searched by the full mint address and then matched on it exactly: a search
 * by name returns every copy that shares the name, and the passport must
 * describe this token, not a lookalike.
 */
export async function jupiterTokenListing(mint: string): Promise<ToolResult<TokenListing>> {
  const result = await cached<SearchEntry[]>(`jup:listing:${mint}`, LISTING_TTL_MS, () =>
    providerFetch<SearchEntry[]>({
      provider: "jupiter",
      url: `${GATEWAY}/tokens/v2/search?query=${encodeURIComponent(mint)}`,
      headers: headers(),
      timeoutMs: 6_000,
    }),
  );
  if (!result.ok || result.data === undefined) {
    return fail<TokenListing>("jupiter", result.error?.code ?? "UPSTREAM_UNAVAILABLE", result.error?.message ?? "Jupiter's token index did not answer.");
  }
  const entry = (Array.isArray(result.data) ? result.data : []).find((candidate) => candidate.id === mint);
  if (entry === undefined) return fail<TokenListing>("jupiter", "NOT_FOUND", "Jupiter does not list this mint.");
  return ok<TokenListing>(
    {
      mint,
      name: typeof entry.name === "string" ? entry.name : null,
      symbol: typeof entry.symbol === "string" ? entry.symbol : null,
      icon: typeof entry.icon === "string" ? entry.icon : null,
      verified: entry.isVerified === true,
      tags: Array.isArray(entry.tags) ? entry.tags.filter((tag): tag is string => typeof tag === "string") : [],
      holderCount: typeof entry.holderCount === "number" ? entry.holderCount : null,
      updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : null,
    },
    "jupiter",
  );
}

/**
 * Jupiter's full entries for a search — every field the index returns, for
 * the token analysis to parse (lib/analysis/parse.ts) — cached like the
 * listing. Raw on purpose: the parse checks each field it uses.
 */
export async function jupiterTokenSearch(query: string): Promise<ToolResult<unknown[]>> {
  const result = await cached<unknown[]>(`jup:search:${query}`, LISTING_TTL_MS, () =>
    providerFetch<unknown[]>({
      provider: "jupiter",
      url: `${GATEWAY}/tokens/v2/search?query=${encodeURIComponent(query)}`,
      headers: headers(),
      timeoutMs: 6_000,
    }),
  );
  if (!result.ok || result.data === undefined) {
    return fail<unknown[]>("jupiter", result.error?.code ?? "UPSTREAM_UNAVAILABLE", result.error?.message ?? "Jupiter's token index did not answer.");
  }
  return ok<unknown[]>(Array.isArray(result.data) ? result.data : [], "jupiter");
}

/**
 * Every token Jupiter's index tags verified — several thousand entries,
 * about 5 MB — for a caller that keeps the few it needs and caches those
 * (the tokenized stocks, lib/providers/jupiterStocks.ts). Not put through
 * `cached`: the shared cache is no place for a payload this size.
 */
export async function jupiterVerifiedTokens(): Promise<ToolResult<unknown[]>> {
  const result = await providerFetch<unknown[]>({
    provider: "jupiter",
    url: `${GATEWAY}/tokens/v2/tag?query=verified`,
    headers: headers(),
    timeoutMs: 15_000,
  });
  if (!result.ok || result.data === undefined) {
    return fail<unknown[]>("jupiter", result.error?.code ?? "UPSTREAM_UNAVAILABLE", result.error?.message ?? "Jupiter's token index did not answer.");
  }
  return ok<unknown[]>(Array.isArray(result.data) ? result.data : [], "jupiter");
}

/* ---------------------------------------------------------------------------
   Prices
--------------------------------------------------------------------------- */

interface PriceV3Entry {
  usdPrice: number;
  decimals?: number;
  priceChange24h?: number;
  liquidity?: number;
  blockId?: number;
}

/**
 * USD prices for Solana mints.
 *
 * Batched: the endpoint takes a comma-separated list, so one call covers a
 * whole wallet. A mint the endpoint does not know is simply absent from the
 * response — it is reported as a warning rather than defaulted to zero,
 * because a token with an unknown price and a token worth nothing are
 * different facts and only one of them belongs in a total.
 */
export async function jupiterPrices(mints: string[]): Promise<ToolResult<PriceQuote[]>> {
  const unique = [...new Set(mints.map((mint) => mint.trim()).filter((mint) => mint.length > 0))];
  if (unique.length === 0) return ok<PriceQuote[]>([], "jupiter");

  /* Chunked so a large wallet cannot build a URL the gateway rejects. */
  const CHUNK = 50;
  const groups: string[][] = [];
  for (let index = 0; index < unique.length; index += CHUNK) {
    groups.push(unique.slice(index, index + CHUNK));
  }

  const quotes: PriceQuote[] = [];
  const warnings: string[] = [];
  let anyFailed = false;

  for (const group of groups) {
    const key = `jup:price:${group.join(",")}`;
    const result = await cached<Record<string, PriceV3Entry>>(key, PRICE_TTL_MS, () =>
      providerFetch<Record<string, PriceV3Entry>>({
        provider: "jupiter",
        url: `${GATEWAY}/price/v3?ids=${group.join(",")}`,
        headers: headers(),
        timeoutMs: 5_000,
      }),
    );

    if (!result.ok || result.data === undefined) {
      anyFailed = true;
      warnings.push(result.error?.message ?? "A price batch could not be read.");
      continue;
    }

    for (const [mint, entry] of Object.entries(result.data)) {
      if (typeof entry?.usdPrice !== "number" || !Number.isFinite(entry.usdPrice)) continue;
      quotes.push({
        id: mint,
        usdPrice: entry.usdPrice,
        change24hPct: typeof entry.priceChange24h === "number" ? entry.priceChange24h : undefined,
        decimals: typeof entry.decimals === "number" ? entry.decimals : undefined,
        liquidityUsd: typeof entry.liquidity === "number" ? entry.liquidity : undefined,
      });
    }
  }

  const missing = unique.filter((mint) => !quotes.some((quote) => quote.id === mint));
  if (missing.length > 0) {
    warnings.push(
      `No price returned for ${missing.length} mint${missing.length === 1 ? "" : "s"}.`,
    );
  }

  if (quotes.length === 0 && anyFailed) {
    return fail<PriceQuote[]>("jupiter", "UPSTREAM_UNAVAILABLE", warnings[0] ?? "No prices.");
  }

  return ok(quotes, "jupiter", { partial: warnings.length > 0, warnings });
}

/* ---------------------------------------------------------------------------
   Swap quotes

   Swap API V2: GET /swap/v2/order builds the order, POST /swap/v2/execute
   submits a signed one. Both halves are implemented here.

   The signature comes from the operator's own wallet, in their own browser,
   through Privy. This server never holds a key and never signs: it hands out
   the unsigned bytes Jupiter built and takes back signed bytes it does not
   parse. That is the whole safety property — a bug here cannot move funds
   without a signature that only the operator's browser can produce.

   Notably `order` REQUIRES a real taker with a real balance — verified live:
   a taker holding nothing returns 400 "Winning quote has no transaction".
   So a quote is inherently account-specific and cannot be fetched
   speculatively for a wallet that cannot afford the trade. That is a feature:
   it means a quote shown to a user was executable at the moment it was read.
--------------------------------------------------------------------------- */

interface OrderResponse {
  inputMint?: string;
  outputMint?: string;
  inAmount?: string;
  outAmount?: string;
  otherAmountThreshold?: string;
  priceImpactPct?: string | number;
  slippageBps?: number;
  requestId?: string;
  /**
   * Base64, unsigned.
   *
   * Verified live: an EMPTY STRING, not null and not absent, is what comes
   * back for a taker who cannot afford the trade — alongside HTTP 200, a full
   * set of prices, and `error: "Insufficient funds"`. So emptiness is the
   * signal, and the length check below is the one that matters.
   */
  transaction?: string | null;
  /** Jupiter's own reason when it priced a route it could not build. */
  error?: string | null;
  errorMessage?: string | null;
  routePlan?: Array<{ swapInfo?: { label?: string } }>;
}

export interface SwapQuoteRequest {
  inputMint: string;
  outputMint: string;
  /** Base units of the input mint, as a string. */
  amount: string;
  /** The wallet that would sign. Required — see the note above. */
  taker: string;
  slippageBps?: number;
}

/**
 * A live, executable swap quote.
 *
 * Not cached. A cached quote is a stale quote, and a stale quote shown as
 * executable is how someone confirms a trade at a price that no longer
 * exists. Every call is fresh, and `expiresAt` tells the confirmation step
 * when to re-fetch.
 */
export async function jupiterSwapQuote(
  request: SwapQuoteRequest,
): Promise<ToolResult<SwapQuote>> {
  if (apiKey() === undefined) {
    return fail<SwapQuote>(
      "jupiter",
      "AUTH",
      "JUPITER_API_KEY is not configured, so swap quotes are unavailable.",
    );
  }

  const amount = request.amount.trim();
  if (!/^\d+$/.test(amount) || amount === "0") {
    return fail<SwapQuote>(
      "jupiter",
      "INVALID_REQUEST",
      "The swap amount must be a positive integer in the input mint's base units.",
    );
  }

  const params = new URLSearchParams({
    inputMint: request.inputMint,
    outputMint: request.outputMint,
    amount,
    taker: request.taker,
  });
  if (request.slippageBps !== undefined) {
    params.set("slippageBps", String(request.slippageBps));
  }

  const result = await providerFetch<OrderResponse>({
    provider: "jupiter",
    url: `${GATEWAY}/swap/v2/order?${params.toString()}`,
    headers: headers(),
    timeoutMs: 8_000,
    /* Not retried: each attempt is a fresh quote at a different price, so a
       "retry" is really a second unrelated question. */
    attempts: 1,
  });

  if (!result.ok || result.data === undefined) {
    return fail<SwapQuote>(
      "jupiter",
      result.error?.code ?? "UPSTREAM_UNAVAILABLE",
      result.error?.message ?? "No quote was returned.",
    );
  }

  /* The order carries the same fee and router fields as a quote-only one;
     read as optional, they change nothing for a caller that ignores them. */
  const order = result.data as QuoteOnlyResponse;
  if (typeof order.outAmount !== "string" || order.outAmount.length === 0) {
    return fail<SwapQuote>(
      "jupiter",
      "NOT_FOUND",
      "No route was found for that pair and size.",
    );
  }
  const networkFees = networkFeesOf(order);

  const impact =
    typeof order.priceImpactPct === "string"
      ? Number(order.priceImpactPct)
      : order.priceImpactPct;

  return ok<SwapQuote>(
    {
      inputMint: order.inputMint ?? request.inputMint,
      outputMint: order.outputMint ?? request.outputMint,
      inAmount: order.inAmount ?? amount,
      outAmount: order.outAmount,
      minOutAmount: order.otherAmountThreshold,
      priceImpactPct: Number.isFinite(impact) ? (impact as number) * 100 : undefined,
      slippageBps: order.slippageBps,
      routeLabels: (order.routePlan ?? [])
        .map((leg) => leg.swapInfo?.label)
        .filter((label): label is string => typeof label === "string"),
      quoteRef: order.requestId,
      unsignedTransaction:
        typeof order.transaction === "string" && order.transaction.length > 0
          ? order.transaction
          : undefined,
      unexecutableReason:
        typeof order.transaction === "string" && order.transaction.length > 0
          ? undefined
          : (order.errorMessage ?? order.error ?? undefined),
      /* Jupiter does not publish an expiry on the order, so this is Elyra's
         own freshness policy rather than a claim about theirs: past this the
         confirmation step re-quotes and compares before it will execute. */
      expiresAt: new Date(Date.now() + 20_000).toISOString(),
      ...(typeof order.swapMode === "string" ? { swapMode: order.swapMode } : {}),
      ...(typeof order.feeBps === "number" && Number.isInteger(order.feeBps) && order.feeBps >= 0 ? { feeBps: order.feeBps } : {}),
      ...(typeof order.feeMint === "string" && order.feeMint.length > 0 ? { feeMint: order.feeMint } : {}),
      ...(typeof order.router === "string" && order.router.length > 0 ? { router: order.router } : {}),
      ...(networkFees === null ? {} : { networkFees }),
    },
    "jupiter",
  );
}

/* ---------------------------------------------------------------------------
   Quote-only orders — Exit Watch's indicative estimates

   The same /swap/v2/order, asked WITHOUT a taker. Jupiter's docs: with no
   taker the response is a quote and `transaction` is null — a price check,
   with nothing to sign. That is exactly the estimate Exit Watch needs, and
   it keeps estimates and orders apart by construction: nothing returned here
   can be executed, and `jupiterSwapQuote` above remains the one path that
   builds a signable order, for the session's wallet, in the swap dialog.

   No optional parameters are sent. Any of them (slippage, exclusions) puts
   the order in "manual" mode and can narrow which routers compete, and the
   estimate should be what the swap dialog's own order would be offered.

   Verified against the live API while writing this: a priced quote is 200
   with `transaction: null`; "no route" and an amount below what any router
   will quote are the same 400 `{"error":"Failed to get quotes"}`; an
   unknown mint is a 400 naming it. Exit Watch tells the floor from a
   missing market by comparing sizes (lib/exitWatch/engine.ts).
--------------------------------------------------------------------------- */

export interface IndicativeQuoteRequest {
  inputMint: string;
  outputMint: string;
  /** Base units of the input mint, as a string. */
  amount: string;
}

export interface IndicativeQuote {
  inputMint: string;
  outputMint: string;
  /** Base units, as strings. `inAmount` is held to the amount asked. */
  inAmount: string;
  outAmount: string;
  /** Jupiter's worst case after its own slippage setting, base units. */
  minOutAmount: string | null;
  /** In percent, from `priceImpact` (Jupiter's `priceImpactPct` is deprecated). */
  priceImpactPct: string | null;
  /** Total fee rate, already inside `outAmount`. */
  feeBps: number | null;
  feeMint: string | null;
  router: string | null;
  routeLabels: string[];
  /** Jupiter's id for this quote. A reference only: nothing here can be executed. */
  requestId: string | null;
  /** Network fees Jupiter priced for this order, or null when it priced none (see `networkFeesOf`). */
  networkFees: QuoteNetworkFees | null;
  quotedAt: string;
}

/** Solana network fees as Jupiter states them on an order, in lamports. Never inside `outAmount`. */
export interface QuoteNetworkFees {
  signatureLamports: string;
  prioritizationLamports: string;
  rentLamports: string;
  totalLamports: string;
  /** Who Jupiter says pays them; null when it names nobody. */
  payer: string | null;
}

interface QuoteOnlyResponse extends OrderResponse {
  swapMode?: string;
  priceImpact?: number | string;
  feeBps?: number;
  feeMint?: string;
  router?: string;
  signatureFeeLamports?: number | string;
  signatureFeePayer?: string | null;
  prioritizationFeeLamports?: number | string;
  prioritizationFeePayer?: string | null;
  rentFeeLamports?: number | string;
  rentFeePayer?: string | null;
}

const INTEGER = /^\d+$/;

/** Reads Jupiter's 400 bodies into what they mean, in this adapter's words. */
function classifyOrderError(status: number, body: string): { code: "NOT_FOUND" | "INVALID_REQUEST"; message: string } | null {
  if (status !== 400) return null;
  let error: unknown;
  try {
    error = (JSON.parse(body) as { error?: unknown }).error;
  } catch {
    return null;
  }
  if (typeof error !== "string") return null;
  if (error === "Failed to get quotes") return { code: "NOT_FOUND", message: "Jupiter found no route for this pair at this size." };
  if (error.includes("not a valid token mint")) return { code: "INVALID_REQUEST", message: "Jupiter does not recognise this token mint." };
  return null;
}

function lamports(value: unknown): bigint | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return BigInt(value);
  if (typeof value === "string" && INTEGER.test(value)) return BigInt(value);
  return null;
}

/**
 * The network fees on an order, when Jupiter actually priced them.
 *
 * Verified live (2026-12-08): asked with no taker, the order carries
 * `signatureFeeLamports`, `prioritizationFeeLamports` and `rentFeeLamports`
 * as 0 with every payer null — not "free", but "not computed for anyone",
 * since fees depend on the wallet that signs. So they count as priced only
 * when Jupiter names a payer or states a non-zero amount; otherwise this is
 * null and the estimate says network fees are not included.
 */
export function networkFeesOf(order: QuoteOnlyResponse): QuoteNetworkFees | null {
  const signature = lamports(order.signatureFeeLamports);
  const prioritization = lamports(order.prioritizationFeeLamports);
  const rent = lamports(order.rentFeeLamports);
  const payers = [order.signatureFeePayer, order.prioritizationFeePayer, order.rentFeePayer].filter(
    (payer): payer is string => typeof payer === "string" && payer.length > 0,
  );
  const zero = BigInt(0);
  const total = (signature ?? zero) + (prioritization ?? zero) + (rent ?? zero);
  if (signature === null && prioritization === null && rent === null) return null;
  if (payers.length === 0 && total === zero) return null;
  return {
    signatureLamports: (signature ?? zero).toString(),
    prioritizationLamports: (prioritization ?? zero).toString(),
    rentLamports: (rent ?? zero).toString(),
    totalLamports: total.toString(),
    payer: payers[0] ?? null,
  };
}

/**
 * Holds a quote-only response to the question asked. A response for another
 * pair, another amount or another mode is a malformed answer, not a quote;
 * an output of zero is no route at this size.
 */
export function parseIndicativeQuote(
  body: unknown,
  request: IndicativeQuoteRequest,
  quotedAt: string,
): { ok: true; quote: IndicativeQuote } | { ok: false; code: "NOT_FOUND" | "UPSTREAM_UNAVAILABLE"; message: string } {
  if (body === null || typeof body !== "object") return { ok: false, code: "UPSTREAM_UNAVAILABLE", message: "Jupiter's answer was not a quote." };
  const order = body as QuoteOnlyResponse;

  if (order.inputMint !== request.inputMint || order.outputMint !== request.outputMint) {
    return { ok: false, code: "UPSTREAM_UNAVAILABLE", message: "Jupiter answered for a different pair than the one asked." };
  }
  if (order.inAmount !== request.amount) {
    return { ok: false, code: "UPSTREAM_UNAVAILABLE", message: "Jupiter answered for a different amount than the one asked." };
  }
  if (order.swapMode !== undefined && order.swapMode !== "ExactIn") {
    return { ok: false, code: "UPSTREAM_UNAVAILABLE", message: "Jupiter answered in a mode other than exact input." };
  }
  if (typeof order.outAmount !== "string" || !INTEGER.test(order.outAmount)) {
    return { ok: false, code: "NOT_FOUND", message: "Jupiter returned no output amount for this size." };
  }
  if (BigInt(order.outAmount) === BigInt(0)) {
    return { ok: false, code: "NOT_FOUND", message: "Jupiter quoted no output at this size." };
  }

  const impact = typeof order.priceImpact === "number" ? order.priceImpact : typeof order.priceImpact === "string" ? Number(order.priceImpact) : Number.NaN;
  return {
    ok: true,
    quote: {
      inputMint: order.inputMint,
      outputMint: order.outputMint,
      inAmount: order.inAmount,
      outAmount: order.outAmount,
      minOutAmount: typeof order.otherAmountThreshold === "string" && INTEGER.test(order.otherAmountThreshold) ? order.otherAmountThreshold : null,
      priceImpactPct: Number.isFinite(impact) ? String(impact) : null,
      feeBps: typeof order.feeBps === "number" && Number.isFinite(order.feeBps) ? order.feeBps : null,
      feeMint: typeof order.feeMint === "string" ? order.feeMint : null,
      router: typeof order.router === "string" ? order.router : null,
      routeLabels: (order.routePlan ?? []).map((leg) => leg.swapInfo?.label).filter((label): label is string => typeof label === "string"),
      requestId: typeof order.requestId === "string" ? order.requestId : null,
      networkFees: networkFeesOf(order),
      quotedAt,
    },
  };
}

/**
 * An indicative quote: what Jupiter would pay for `amount` right now,
 * with no wallet named and nothing signable.
 *
 * Never cached — a quote is a moment. Retried once on a rate limit, a
 * timeout or an outage, which is safe here and only here: asking for a price
 * again commits nobody to anything, whereas `jupiterSwapQuote` builds a
 * transaction and is never retried. Works without JUPITER_API_KEY at
 * Jupiter's keyless rate.
 */
export async function jupiterIndicativeQuote(request: IndicativeQuoteRequest): Promise<ToolResult<IndicativeQuote>> {
  const amount = request.amount.trim();
  if (!INTEGER.test(amount) || BigInt(amount) === BigInt(0)) {
    return fail<IndicativeQuote>("jupiter", "INVALID_REQUEST", "The amount must be a positive integer in the input mint's base units.");
  }
  const asked = { ...request, amount };
  const params = new URLSearchParams({ inputMint: asked.inputMint, outputMint: asked.outputMint, amount });

  const result = await providerFetch<unknown>({
    provider: "jupiter",
    url: `${GATEWAY}/swap/v2/order?${params.toString()}`,
    headers: headers(),
    timeoutMs: 8_000,
    attempts: 2,
    classifyError: classifyOrderError,
  });
  if (!result.ok || result.data === undefined) {
    return fail<IndicativeQuote>("jupiter", result.error?.code ?? "UPSTREAM_UNAVAILABLE", result.error?.message ?? "No quote was returned.");
  }

  const parsed = parseIndicativeQuote(result.data, asked, result.asOf);
  return parsed.ok ? ok<IndicativeQuote>(parsed.quote, "jupiter", { asOf: result.asOf }) : fail<IndicativeQuote>("jupiter", parsed.code, parsed.message);
}

/* ---------------------------------------------------------------------------
   Executing a signed swap
--------------------------------------------------------------------------- */

interface ExecuteResponse {
  status?: string;
  signature?: string;
  code?: number;
  error?: string;
}

export interface SwapExecution {
  /** The on-chain signature. Present only once the swap actually landed. */
  signature: string;
}

/**
 * Submits a swap the operator signed, and reports whether it landed.
 *
 * Jupiter broadcasts and polls for confirmation itself, so this returns a
 * landed transaction or an error — never an optimistic "sent". A signature
 * reported for something that never confirmed is the one outcome worth
 * ruling out: it is indistinguishable from success to everything downstream.
 *
 * `quoteRef` must be the one from the order that produced these bytes —
 * Jupiter's `requestId`, carried under this name everywhere above the
 * adapter. Jupiter pairs them, which is what stops a signature from one
 * quote being replayed against another.
 */
export async function jupiterSwapExecute(input: {
  /** Base64, exactly as the wallet returned it. Never rebuilt. */
  signedTransaction: string;
  quoteRef: string;
}): Promise<ToolResult<SwapExecution>> {
  if (apiKey() === undefined) {
    return fail<SwapExecution>(
      "jupiter",
      "AUTH",
      "JUPITER_API_KEY is not configured, so swaps cannot be submitted.",
    );
  }

  const result = await providerFetch<ExecuteResponse>({
    provider: "jupiter",
    url: `${GATEWAY}/swap/v2/execute`,
    method: "POST",
    headers: headers(),
    /* An object, not a string: `providerFetch` serialises the body itself,
       and handing it JSON would encode the JSON. */
    body: {
      signedTransaction: input.signedTransaction,
      requestId: input.quoteRef,
    },
    timeoutMs: 60_000,
    /* Never retried. A retry here is a second submission of a transaction
       that may already have landed — at best wasted, at worst a double swap.
       Solana's own replay protection makes that unlikely rather than
       impossible, and "unlikely" is not a basis for resending someone's
       money. A failed submit is reported and re-quoted instead. */
    attempts: 1,
  });

  if (!result.ok || result.data === undefined) {
    return fail<SwapExecution>(
      "jupiter",
      result.error?.code ?? "UPSTREAM_UNAVAILABLE",
      result.error?.message ?? "The swap could not be submitted.",
    );
  }

  const response = result.data;

  /* Jupiter answers 200 with a failed status, so the HTTP code is not the
     outcome. The swap failing on-chain and the request failing look nothing
     alike to the operator and must not be reported alike. */
  if (response.status !== "Success" || typeof response.signature !== "string") {
    return fail<SwapExecution>(
      "jupiter",
      "UPSTREAM_UNAVAILABLE",
      response.error ??
        `The swap did not land${response.code === undefined ? "" : ` (code ${response.code})`}.`,
    );
  }

  return ok<SwapExecution>({ signature: response.signature }, "jupiter");
}
