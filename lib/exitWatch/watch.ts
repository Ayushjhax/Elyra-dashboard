import { compare, parseDec } from "@/lib/exitWatch/decimal";
import { exitWatchHref, formatBps, formatTokenAmount, positionLabel } from "@/lib/exitWatch/present";
import type { ExitReference, ExitStep, IndicativeQuoteRef, PriceRead } from "@/lib/exitWatch/types";
import { fromBaseUnits } from "@/lib/solana/amount";

/* ---------------------------------------------------------------------------
   Exit Watch alerts — "watch this size". Pure, and client-safe.

   A rule is one holding, one exact input amount in base units and the most
   the person would give up to sell it, in basis points under CoinGecko's
   price. The scheduler re-quotes that one size and this module decides what
   the reading means:

   - A reading is VALID only on a fresh CoinGecko price for the token and for
     USDC and either a fresh Jupiter quote or Jupiter's definite "no route".
     Anything else — a stale or missing price, a failed or rate-limited
     quote, a timeout — is recorded as the last attempt and changes nothing
     else: the previous valid reading stays the one the next is compared
     with.
   - A notice fires on a CROSSING between two valid readings: within the
     limit, then over it (or no route), while the rule is armed. The first
     valid reading only sets the baseline, so a rule made on a size already
     over its limit does not alert until it has been within it.
   - Firing disarms the rule. It RE-ARMS on a valid reading at or under 90% of
     the limit, so a size sitting on the line does not alert at every check.

   Nothing here, or anywhere an alert is evaluated or delivered, trades.
--------------------------------------------------------------------------- */

/** How often an active rule is re-quoted after a valid reading. */
export const WATCH_INTERVAL_MS = 15 * 60_000;
/** After a failed or stale read, the next tick tries again. */
export const WATCH_RETRY_MS = 5 * 60_000;
/** Rules evaluated per scheduler pass, at most. Each is one balance read, one price read and one quote. */
export const WATCH_BATCH = 8;
/** Rules one account may hold. */
export const MAX_WATCH_RULES = 20;
/** A Jupiter quote older than this when the reading is judged is not evidence of now. */
export const QUOTE_FRESH_MS = 2 * 60_000;
/** The limit's bounds, in whole basis points: 0.01% to 50%. */
export const MIN_SHORTFALL_BPS = 1;
export const MAX_SHORTFALL_BPS = 5000;
/** Re-arms at or under this share of the limit: nine tenths. */
export const REARM_SHARE = { num: 9, den: 10 } as const;
/** Notices the bell and the page list, newest first. */
export const NOTICE_LIMIT = 20;

export type WatchStatus = "active" | "paused";
/** The previous valid reading. `pending` until there is one. */
export type WatchState = "pending" | "within" | "over" | "no_route";
/** What the last attempt found. Everything but `valid` leaves the valid state as it was. */
export type WatchOutcome =
  | "valid"
  | "stale_reference"
  | "no_reference"
  | "reference_error"
  | "rate_limited"
  | "quote_error"
  | "stale_quote"
  | "below_minimum"
  | "balance_short"
  | "balance_unknown";

/** The facts a valid reading — and so a notice — rests on: every figure with its source and its time. */
export interface WatchEvidence {
  /** When the reading was taken. */
  checkedAt: string;
  /** The token's CoinGecko price, as chosen. */
  token: Pick<PriceRead, "basis" | "priceUsd" | "observedAt" | "observedBy"> | null;
  usdc: Pick<PriceRead, "basis" | "priceUsd" | "observedAt" | "observedBy"> | null;
  /** When Elyra read CoinGecko. */
  referenceFetchedAt: string | null;
  /** Jupiter's quote for the exact amount, or null on no route. */
  quote: Pick<IndicativeQuoteRef, "outAmount" | "outAmountDecimal" | "router" | "routeLabels" | "priceImpactPct" | "quotedAt" | "requestId"> | null;
  /** amount × the token's price, and the quote × USDC's price, in USD — exact decimal strings. */
  referenceUsd: string | null;
  quotedUsd: string | null;
  shortfallBps: string | null;
  /** Jupiter's own words for a no-route answer. */
  noRoute: string | null;
}

export type WatchReading =
  | { valid: true; state: "within" | "over" | "no_route"; shortfallBps: string | null; evidence: WatchEvidence }
  | { valid: false; outcome: Exclude<WatchOutcome, "valid" | "balance_short" | "balance_unknown">; detail: string };

function priceFacts(read: PriceRead | null): WatchEvidence["token"] {
  return read === null ? null : { basis: read.basis, priceUsd: read.priceUsd, observedAt: read.observedAt, observedBy: read.observedBy };
}

/**
 * What one re-quote of a watched size says. `step` is the engine's
 * evaluation of that one amount against the rule's limit (so its
 * `withinTolerance` was decided exactly); `reference` is the CoinGecko read
 * it used.
 */
export function readingOf(input: { step: ExitStep; reference: ExitReference; checkedAt: string; now: number }): WatchReading {
  const { step, reference } = input;
  if (reference.status === "error") return { valid: false, outcome: "reference_error", detail: reference.error?.message ?? "CoinGecko could not be reached." };
  if (reference.status === "missing") return { valid: false, outcome: "no_reference", detail: "CoinGecko had no price for this token or for USDC." };
  if (reference.status === "stale") return { valid: false, outcome: "stale_reference", detail: "CoinGecko's price was too old to judge against." };

  const evidence: WatchEvidence = {
    checkedAt: input.checkedAt,
    token: priceFacts(reference.token),
    usdc: priceFacts(reference.usdc),
    referenceFetchedAt: reference.fetchedAt,
    quote: null,
    referenceUsd: step.referenceUsd,
    quotedUsd: null,
    shortfallBps: null,
    noRoute: null,
  };

  switch (step.status) {
    case "no_route":
      return { valid: true, state: "no_route", shortfallBps: null, evidence: { ...evidence, noRoute: step.error?.message ?? "No route." } };
    case "rate_limited":
      return { valid: false, outcome: "rate_limited", detail: step.error?.message ?? "Jupiter's rate limit was reached." };
    case "below_minimum":
      return { valid: false, outcome: "below_minimum", detail: step.error?.message ?? "Jupiter does not quote a size this small." };
    case "quoted":
      break;
    default:
      return { valid: false, outcome: "quote_error", detail: step.error?.message ?? "Jupiter did not answer." };
  }

  const quote = step.quote;
  if (quote === null) return { valid: false, outcome: "quote_error", detail: "Jupiter's answer carried no quote." };
  const quotedAt = Date.parse(quote.quotedAt);
  if (!Number.isFinite(quotedAt) || input.now - quotedAt > QUOTE_FRESH_MS) {
    return { valid: false, outcome: "stale_quote", detail: "Jupiter's quote was too old to judge against." };
  }
  if (step.shortfallBps === null || step.withinTolerance === null) {
    return { valid: false, outcome: "no_reference", detail: "There was no price to measure the quote against." };
  }
  return {
    valid: true,
    state: step.withinTolerance ? "within" : "over",
    shortfallBps: step.shortfallBps,
    evidence: {
      ...evidence,
      quote: {
        outAmount: quote.outAmount,
        outAmountDecimal: quote.outAmountDecimal,
        router: quote.router,
        routeLabels: quote.routeLabels,
        priceImpactPct: quote.priceImpactPct,
        quotedAt: quote.quotedAt,
        requestId: quote.requestId,
      },
      quotedUsd: step.quotedUsd,
      shortfallBps: step.shortfallBps,
    },
  };
}

/** Whether a shortfall is back far enough inside the limit to re-arm: at or under nine tenths of it, exactly. */
export function rearms(shortfallBps: string | null, maxShortfallBps: number): boolean {
  if (shortfallBps === null) return false;
  const shortfall = parseDec(shortfallBps);
  if (shortfall === null) return false;
  /* shortfall ≤ max × 9/10  ⇔  shortfall × 10 ≤ max × 9 */
  const scaled = { n: shortfall.n * BigInt(REARM_SHARE.den), s: shortfall.s };
  const bound = { n: BigInt(maxShortfallBps) * BigInt(REARM_SHARE.num), s: 0 };
  return compare(scaled, bound) <= 0;
}

/** The rearm line in basis points, for the page: 90% of the limit. */
export function rearmBps(maxShortfallBps: number): string {
  return String((maxShortfallBps * REARM_SHARE.num) / REARM_SHARE.den);
}

export interface WatchDecision {
  state: Exclude<WatchState, "pending">;
  armed: boolean;
  /** True exactly when this reading is a crossing: tell the person. */
  fire: boolean;
}

/**
 * What a valid reading does to a rule. A crossing is within → over (or no
 * route) while armed; it fires and disarms. A disarmed rule re-arms on a
 * reading at or under 90% of the limit. Nothing else fires.
 */
export function decideWatch(previous: { state: WatchState; armed: boolean }, reading: Extract<WatchReading, { valid: true }>, maxShortfallBps: number): WatchDecision {
  const beyond = reading.state === "over" || reading.state === "no_route";
  if (previous.armed && previous.state === "within" && beyond) return { state: reading.state, armed: false, fire: true };
  if (!previous.armed && reading.state === "within" && rearms(reading.shortfallBps, maxShortfallBps)) return { state: "within", armed: true, fire: false };
  return { state: reading.state, armed: previous.armed, fire: false };
}

/* ---------------------------------------------------------------------------
   Input
--------------------------------------------------------------------------- */

const BASE_UNITS = /^[1-9][0-9]{0,38}$/;
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export interface WatchRequest {
  /** A mint, or "SOL" for native SOL. */
  mint: string;
  amount: string;
  maxShortfallBps: number;
}

/** A create request, checked field by field, or why not. */
export function parseWatchRequest(body: unknown): WatchRequest | { error: string; code: string } {
  if (body === null || typeof body !== "object") return { error: "Expected a JSON object.", code: "invalid_body" };
  const value = body as Record<string, unknown>;
  const mint = typeof value.mint === "string" ? value.mint.trim() : "";
  if (mint !== "SOL" && !MINT.test(mint)) return { error: "Choose a Solana token by its mint address, or SOL.", code: "invalid_mint" };
  const amount = typeof value.amount === "string" ? value.amount.trim() : "";
  if (!BASE_UNITS.test(amount)) return { error: "The size must be a whole number of base units, above zero.", code: "invalid_amount" };
  const limit = parseLimit(value.maxShortfallBps);
  if (limit === null) return { error: `The limit must be a whole number of basis points from ${MIN_SHORTFALL_BPS} to ${MAX_SHORTFALL_BPS}.`, code: "invalid_limit" };
  return { mint, amount, maxShortfallBps: limit };
}

/** A limit in whole basis points within bounds, from a number or a digit string; else null. */
export function parseLimit(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" && /^[0-9]{1,5}$/.test(value.trim()) ? Number(value.trim()) : Number.NaN;
  return Number.isInteger(number) && number >= MIN_SHORTFALL_BPS && number <= MAX_SHORTFALL_BPS ? number : null;
}

export type WatchPatch =
  | { action: "pause" }
  | { action: "resume" }
  /** Watch what the wallet holds now: the fix for a rule whose balance fell below its size. */
  | { action: "resize"; amount: string }
  | { action: "limit"; maxShortfallBps: number };

export function parseWatchPatch(body: unknown): WatchPatch | { error: string; code: string } {
  if (body === null || typeof body !== "object") return { error: "Expected a JSON object.", code: "invalid_body" };
  const value = body as Record<string, unknown>;
  switch (value.action) {
    case "pause":
    case "resume":
      return { action: value.action };
    case "resize": {
      const amount = typeof value.amount === "string" ? value.amount.trim() : "";
      if (!BASE_UNITS.test(amount)) return { error: "The size must be a whole number of base units, above zero.", code: "invalid_amount" };
      return { action: "resize", amount };
    }
    case "limit": {
      const limit = parseLimit(value.maxShortfallBps);
      if (limit === null) return { error: `The limit must be a whole number of basis points from ${MIN_SHORTFALL_BPS} to ${MAX_SHORTFALL_BPS}.`, code: "invalid_limit" };
      return { action: "limit", maxShortfallBps: limit };
    }
    default:
      return { error: "Say pause, resume, resize or limit.", code: "invalid_action" };
  }
}

/* ---------------------------------------------------------------------------
   What the browser sees
--------------------------------------------------------------------------- */

export interface WatchToken {
  mint: string;
  native: boolean;
  symbol: string | null;
  verified: boolean;
  decimals: number;
}

export interface WatchRule extends WatchToken {
  id: string;
  chain: "solana";
  /** The wallet whose holding this is. */
  owner: string;
  outputMint: string;
  outputDecimals: number;
  amount: string;
  maxShortfallBps: number;
  status: WatchStatus;
  state: WatchState;
  armed: boolean;
  /** The previous valid reading. */
  shortfallBps: string | null;
  validAt: string | null;
  evidence: WatchEvidence | null;
  /** The last attempt, valid or not. */
  checkedAt: string | null;
  outcome: WatchOutcome | null;
  outcomeDetail: string | null;
  /** What one swap from the wallet could spend, as last read. */
  balance: string | null;
  balanceShort: boolean;
  balanceAt: string | null;
  nextDueAt: string;
  createdAt: string;
  /** The position's page. */
  route: string;
}

export interface WatchNotice extends WatchToken {
  id: string;
  ruleId: string | null;
  crossing: number;
  outputDecimals: number;
  amount: string;
  maxShortfallBps: number;
  state: "over" | "no_route";
  shortfallBps: string | null;
  previousShortfallBps: string | null;
  previousValidAt: string | null;
  evidence: WatchEvidence;
  /** When the reading that crossed was taken. */
  observedAt: string;
  createdAt: string;
  /** The position's page on the website. */
  route: string;
}

/** Where a watched position opens: its Exit Watch page, checked at once (a notice is an explicit click). */
export function watchRoute(token: Pick<WatchToken, "mint" | "native">): string {
  return exitWatchHref({ kind: "mint", mint: token.native ? "SOL" : token.mint }, { run: true });
}

/** What a watched token is called: a verified symbol, else its mint shortened. Native SOL is SOL. */
export function watchLabel(token: Pick<WatchToken, "symbol" | "mint" | "verified" | "native">): string {
  if (token.native) return "SOL";
  return positionLabel(token);
}

/** A size for the eye, from base units. */
export function watchAmount(token: Pick<WatchToken, "decimals">, amount: string): string {
  return formatTokenAmount(fromBaseUnits(amount, token.decimals), token.decimals);
}

/** A time for a plain-text message: to the second, in UTC, said as such. */
export function utcTime(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? `${new Date(ms).toISOString().slice(0, 19).replace("T", " ")} UTC` : iso;
}

/**
 * The one message a crossing becomes on Telegram, the app's inbox and push.
 * English, plain text, and every figure from the notice's own evidence; the
 * website's bell words the same notice in the reader's language.
 */
export function noticeMessage(notice: Omit<WatchNotice, "id" | "createdAt">, siteUrl: string): { title: string; lines: string[] } {
  const label = watchLabel(notice);
  const size = `${watchAmount(notice, notice.amount)} ${label}`;
  const limit = `${formatBps(String(notice.maxShortfallBps))} bps`;
  const { evidence } = notice;
  const lines: string[] = [];
  let title: string;
  if (notice.state === "no_route") {
    title = `Exit Watch · ${label}: no route to sell your watched size`;
    lines.push(`Jupiter found no route to sell ${size} into USDC.`);
  } else {
    title = `Exit Watch · ${label}: past your ${limit} limit`;
    const shortfall = notice.shortfallBps === null ? "—" : `${formatBps(notice.shortfallBps)} bps`;
    const out = evidence.quote === null ? "—" : `${formatTokenAmount(evidence.quote.outAmountDecimal, notice.outputDecimals)} USDC`;
    lines.push(`Selling ${size} would get about ${out}, ${shortfall} under CoinGecko's price. Your limit is ${limit}.`);
  }
  if (notice.previousShortfallBps !== null && notice.previousValidAt !== null) {
    lines.push(`It was ${formatBps(notice.previousShortfallBps)} bps at ${utcTime(notice.previousValidAt)}.`);
  }
  const price = evidence.token === null ? null : `CoinGecko ${evidence.token.basis === "aggregate" ? "aggregate" : "on-chain"} price as of ${utcTime(evidence.token.observedAt)}`;
  const quote = evidence.quote === null ? `Jupiter, checked ${utcTime(evidence.checkedAt)}` : `Jupiter quote at ${utcTime(evidence.quote.quotedAt)}`;
  lines.push(`Sources: ${[price, quote].filter((part) => part !== null).join("; ")}. Indicative only. Nothing was traded.`);
  lines.push(`This alert is now off until a check is back at or under ${formatBps(rearmBps(notice.maxShortfallBps))} bps.`);
  lines.push(`Open the position: ${siteUrl}${notice.route}`);
  return { title, lines };
}
