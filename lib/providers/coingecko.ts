import "server-only";

import { optional } from "@/lib/env";
import { parseCoinMarkets, pickCoinId, type CoinMarket } from "@/lib/analysis/parse";
import { cached } from "@/lib/market/cache";
import { COINGECKO_IDS } from "@/lib/market/coingecko/ids";
import {
  parseMarketQuotes,
  parseOnchainTokenData,
  parseOnchainTokenPrices,
  parseLiquidityEvents,
  parseTokenPools,
  parseTokenPrices,
  type CoinGeckoQuote,
  type LiquidityEvent,
  type OnchainPool,
  type OnchainTokenData,
  type TokenQuote,
} from "@/lib/market/coingecko/parse";

/* ---------------------------------------------------------------------------
   CoinGecko — Elyra's price of record.

   Spot prices, portfolio marks, the 24h window, market cap, FDV, supply and
   Solana token prices by mint come from here first (lib/market/prices.ts
   decides the order; Pyth answers where CoinGecko has no fresh price). Every
   read is server-side, its key sent as a header and never in a URL, and every
   answer goes through the shared market cache, so a busy page costs one
   upstream request per refresh rather than one per viewer.

   ── Plans ──────────────────────────────────────────────────────────────

   The key decides the host, the header and how often a price can change
   (CoinGecko's own cache, per its endpoint docs):

     COINGECKO_PRO_API_KEY  paid plan   pro-api.coingecko.com   20s (30s for
                                        x-cg-pro-api-key         /coins/markets),
                                                                 on-chain live
     COINGECKO_API_KEY      Demo        api.coingecko.com        60s
                                        x-cg-demo-api-key
     neither                keyless     api.coingecko.com        60s, a low
                                                                 per-address limit

   Without a key, `/onchain` answers 401 and `/simple/token_price` takes one
   address per request, so a keyless read prices Solana tokens through
   GeckoTerminal's public API (CoinGecko's on-chain data, same paths without
   `/onchain`) and skips the aggregate.

   ── Budget ─────────────────────────────────────────────────────────────

   Coins are read a page of 250 at a time by id, from `COINGECKO_IDS` in
   market-cap order, and only the pages a read needs: one request per
   refresh covers the 250 largest coins Pyth also lists, whatever any number
   of dashboards are watching. Demo allows 100 requests a minute and a
   monthly allowance; a 429 rests every read for a minute, and a refusal of
   the key or the plan rests that endpoint for fifteen, so Pyth answers
   instead of the same refusal being asked for on every poll.
--------------------------------------------------------------------------- */

export type CoinGeckoPlan = "pro" | "demo" | "keyless";

interface Config {
  plan: CoinGeckoPlan;
  base: string;
  onchainBase: string;
  headers: Record<string, string>;
  /** Seconds a coin's price is cached here: CoinGecko's own refresh for the plan. */
  ttl: { markets: number; tokenPrice: number; onchain: number };
}

const PUBLIC_BASE = "https://api.coingecko.com/api/v3";
const PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const GECKOTERMINAL_BASE = "https://api.geckoterminal.com/api/v2";

function config(): Config {
  const pro = optional("COINGECKO_PRO_API_KEY");
  if (pro !== undefined) {
    return {
      plan: "pro",
      base: PRO_BASE,
      onchainBase: `${PRO_BASE}/onchain`,
      headers: { accept: "application/json", "x-cg-pro-api-key": pro },
      ttl: { markets: 30, tokenPrice: 20, onchain: 10 },
    };
  }
  const demo = optional("COINGECKO_API_KEY");
  if (demo !== undefined) {
    return {
      plan: "demo",
      base: PUBLIC_BASE,
      onchainBase: `${PUBLIC_BASE}/onchain`,
      headers: { accept: "application/json", "x-cg-demo-api-key": demo },
      ttl: { markets: 60, tokenPrice: 60, onchain: 60 },
    };
  }
  return {
    plan: "keyless",
    base: PUBLIC_BASE,
    onchainBase: GECKOTERMINAL_BASE,
    headers: { accept: "application/json" },
    ttl: { markets: 60, tokenPrice: 60, onchain: 60 },
  };
}

/** Which plan the configured key is on. */
export function coingeckoPlan(): CoinGeckoPlan {
  return config().plan;
}

/* ---------------------------------------------------------------------------
   Requests
--------------------------------------------------------------------------- */

/* Liquidity events rest on their own: a plan that refuses them (they need
   CoinGecko's Analyst tier) must not silence the prices and pools beside them. */
type Family = "markets" | "token_price" | "onchain" | "search" | "liquidity_events";

export class CoinGeckoError extends Error {
  /** `plan`: not asked at all, because the configured key's plan cannot make this request. */
  readonly kind: "rate_limit" | "refused" | "upstream" | "resting" | "plan";
  readonly status: number | null;

  constructor(kind: CoinGeckoError["kind"], message: string, status: number | null = null) {
    super(message);
    this.name = "CoinGeckoError";
    this.kind = kind;
    this.status = status;
  }
}

const RATE_LIMIT_REST_MS = 60_000;
const REFUSAL_REST_MS = 15 * 60_000;
const TIMEOUT_MS = 8_000;
/** CoinGecko's codes for a key or plan that cannot make this request (docs: Errors & Rate Limits). */
const REFUSAL_CODES = new Set([10002, 10005, 10010, 10011, 10012]);

/** Until when each endpoint family rests; "all" after a rate limit, which is per key. */
const resting = new Map<Family | "all", number>();

function restingUntil(family: Family, now = Date.now()): number | null {
  const until = Math.max(resting.get("all") ?? 0, resting.get(family) ?? 0);
  return until > now ? until : null;
}

/** CoinGecko's error code, from either of the shapes its errors come in. */
function errorCode(body: unknown): number | null {
  const record = body as { error_code?: unknown; status?: { error_code?: unknown } } | null;
  const code = record?.error_code ?? record?.status?.error_code;
  return typeof code === "number" ? code : null;
}

async function get(family: Family, url: string, headers: Record<string, string>): Promise<unknown> {
  const until = restingUntil(family);
  if (until !== null) throw new CoinGeckoError("resting", `CoinGecko is not being asked until ${new Date(until).toISOString()}.`);
  let response: Response;
  try {
    response = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  } catch (error: unknown) {
    throw new CoinGeckoError("upstream", `CoinGecko unreachable: ${error instanceof Error ? error.message : "unknown"}`);
  }
  const body: unknown = await response.json().catch(() => null);
  const code = errorCode(body);
  if (response.status === 429 || code === 429) {
    resting.set("all", Date.now() + RATE_LIMIT_REST_MS);
    throw new CoinGeckoError("rate_limit", "CoinGecko's rate limit was reached; Pyth answers for a minute.", 429);
  }
  if (response.status === 401 || response.status === 403 || (code !== null && REFUSAL_CODES.has(code))) {
    resting.set(family, Date.now() + REFUSAL_REST_MS);
    throw new CoinGeckoError("refused", `CoinGecko refused this request on the configured plan (${code ?? response.status}).`, response.status);
  }
  if (!response.ok) throw new CoinGeckoError("upstream", `CoinGecko answered ${response.status}.`, response.status);
  return body;
}

/** Concurrent reads of the same key share one request. */
const inflight = new Map<string, Promise<unknown>>();

async function shared<T>(key: string, ttl: number, load: () => Promise<T>): Promise<{ value: T; fetchedAt: string }> {
  const existing = inflight.get(key) as Promise<{ value: T; fetchedAt: string }> | undefined;
  if (existing !== undefined) return existing;
  const work = cached(key, ttl, load).finally(() => inflight.delete(key));
  inflight.set(key, work);
  return work;
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** A short stable tag for a list, so a cache key names its contents without spelling them out. */
function tag(items: readonly string[]): string {
  let hash = 0x811c9dc5;
  for (const char of items.join(",")) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

/* ---------------------------------------------------------------------------
   Coins by id — the price of record for Pyth's crypto feeds
--------------------------------------------------------------------------- */

const PAGE = 250;
/** `COINGECKO_IDS` in market-cap order, a request's worth at a time. */
const PAGES: readonly string[][] = chunk([...new Set(Object.values(COINGECKO_IDS))], PAGE);
const PAGE_OF = new Map(PAGES.flatMap((page, index) => page.map((id) => [id, index] as const)));

async function quotePage(index: number, cfg: Config): Promise<{ value: CoinGeckoQuote[]; fetchedAt: string }> {
  const ids = PAGES[index];
  return shared(`cg:quotes:${cfg.plan}:${index}:${tag(ids)}`, cfg.ttl.markets, async () =>
    parseMarketQuotes(
      await get(
        "markets",
        `${cfg.base}/coins/markets?vs_currency=usd&ids=${ids.map(encodeURIComponent).join(",")}&per_page=${PAGE}&page=1&precision=full`,
        cfg.headers,
      ),
    ),
  );
}

/**
 * CoinGecko's quote for each coin asked that `COINGECKO_IDS` holds, read a
 * page at a time and only for the pages those coins are on. A page that
 * fails costs its own coins and no others; when every page asked fails, the
 * first failure is thrown.
 */
export async function coingeckoQuotes(ids: readonly string[]): Promise<{ quotes: Map<string, CoinGeckoQuote>; fetchedAt: string | null }> {
  const cfg = config();
  const pages = [...new Set(ids.map((id) => PAGE_OF.get(id)).filter((page): page is number => page !== undefined))].sort((a, b) => a - b);
  const quotes = new Map<string, CoinGeckoQuote>();
  if (pages.length === 0) return { quotes, fetchedAt: null };
  const settled = await Promise.allSettled(pages.map((page) => quotePage(page, cfg)));
  let fetchedAt: string | null = null;
  for (const outcome of settled) {
    if (outcome.status !== "fulfilled") continue;
    fetchedAt ??= outcome.value.fetchedAt;
    for (const quote of outcome.value.value) quotes.set(quote.id, quote);
  }
  if (quotes.size === 0) {
    const failure = settled.find((outcome): outcome is PromiseRejectedResult => outcome.status === "rejected");
    if (failure !== undefined) throw failure.reason;
  }
  return { quotes, fetchedAt };
}

/* ---------------------------------------------------------------------------
   Tokens by address — Solana marks by mint
--------------------------------------------------------------------------- */

/** Addresses per `/simple/token_price` request on a keyed plan; the docs allow 515. */
const TOKEN_PRICE_CHUNK = 100;
/** Addresses per on-chain request: 30 on Demo, 100 from the Analyst plan (docs). */
const ONCHAIN_CHUNK = 30;

/**
 * CoinGecko's price for each token asked on a platform, aggregated across
 * every venue it tracks. Only coins CoinGecko lists are answered; the rest
 * are absent. Skipped without a key, which allows one address per request.
 */
export async function coingeckoTokenPrices(platform: "solana", addresses: readonly string[]): Promise<Map<string, TokenQuote>> {
  const cfg = config();
  const out = new Map<string, TokenQuote>();
  if (cfg.plan === "keyless" || addresses.length === 0) return out;
  const sorted = [...new Set(addresses)].sort();
  const settled = await Promise.allSettled(
    chunk(sorted, TOKEN_PRICE_CHUNK).map(async (group) => {
      const result = await shared(`cg:token:${cfg.plan}:${platform}:${tag(group)}`, cfg.ttl.tokenPrice, async () =>
        get(
          "token_price",
          `${cfg.base}/simple/token_price/${platform}?contract_addresses=${group.join(",")}&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true&precision=full`,
          cfg.headers,
        ),
      );
      return parseTokenPrices(result.value, group, result.fetchedAt);
    }),
  );
  for (const outcome of settled) if (outcome.status === "fulfilled") for (const [address, quote] of outcome.value) out.set(address, quote);
  return out;
}

/**
 * The same aggregated price by contract address, for a caller that must
 * tell a failed read from a coin CoinGecko does not list: this one throws a
 * CoinGeckoError instead of leaving the address absent. Keyless asks one
 * address per request, the most that plan allows. Exit Watch's first choice
 * of benchmark — CoinGecko's on-chain price is its fallback.
 */
export async function coingeckoAggregateTokenData(
  platform: "solana",
  addresses: readonly string[],
): Promise<{ tokens: Map<string, TokenQuote>; fetchedAt: string }> {
  const cfg = config();
  const sorted = [...new Set(addresses)].sort();
  if (sorted.length === 0) return { tokens: new Map(), fetchedAt: new Date().toISOString() };
  const reads = await Promise.all(
    chunk(sorted, cfg.plan === "keyless" ? 1 : TOKEN_PRICE_CHUNK).map(async (group) => {
      const result = await shared(`cg:token:${cfg.plan}:${platform}:${tag(group)}`, cfg.ttl.tokenPrice, async () =>
        get(
          "token_price",
          `${cfg.base}/simple/token_price/${platform}?contract_addresses=${group.join(",")}&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true&precision=full`,
          cfg.headers,
        ),
      );
      return { tokens: parseTokenPrices(result.value, group, result.fetchedAt), fetchedAt: result.fetchedAt };
    }),
  );
  const tokens = new Map<string, TokenQuote>();
  for (const read of reads) for (const [address, quote] of read.tokens) tokens.set(address, quote);
  const fetchedAt = reads.map((read) => read.fetchedAt).sort().at(-1) as string;
  return { tokens, fetchedAt };
}

/**
 * The price of each token asked on a network, from its best DEX pool as
 * CoinGecko's on-chain data (GeckoTerminal) picks it — which covers a token
 * that trades only on-chain and is not listed as a coin.
 */
export async function coingeckoOnchainPrices(network: "solana", addresses: readonly string[]): Promise<Map<string, TokenQuote>> {
  const cfg = config();
  const out = new Map<string, TokenQuote>();
  if (addresses.length === 0) return out;
  const sorted = [...new Set(addresses)].sort();
  const settled = await Promise.allSettled(
    chunk(sorted, ONCHAIN_CHUNK).map(async (group) => {
      const result = await shared(`cg:onchain:${cfg.plan}:${network}:${tag(group)}`, cfg.ttl.onchain, async () =>
        get("onchain", `${cfg.onchainBase}/simple/networks/${network}/token_price/${group.join(",")}?include_24hr_price_change=true`, cfg.headers),
      );
      return parseOnchainTokenPrices(result.value, group, result.fetchedAt);
    }),
  );
  for (const outcome of settled) if (outcome.status === "fulfilled") for (const [address, quote] of outcome.value) out.set(address, quote);
  return out;
}

/* ---------------------------------------------------------------------------
   On-chain token data and pools — Exit Watch's reference and liquidity evidence

   The same on-chain price read as above, asked to include each token's
   summed reserves and 24h volume and parsed without losing a digit, and the
   token's top pools by liquidity and volume. Both go through the plan's
   host, header and rests, and the shared cache for CoinGecko's own refresh
   period: these are reference figures, each carrying when it was read, not
   live quotes. Exit Watch's quotes come from Jupiter and are never cached.
--------------------------------------------------------------------------- */

/** CoinGecko's attribution for on-chain data, by plan (brand.coingecko.com/resources/attribution-guide). */
export function coingeckoOnchainSource(): { plan: CoinGeckoPlan; name: string; url: string; detail: string } {
  const plan = config().plan;
  return plan === "keyless"
    ? { plan, name: "GeckoTerminal", url: "https://www.geckoterminal.com", detail: "On-chain data provided by GeckoTerminal (CoinGecko's public on-chain API)" }
    : { plan, name: "CoinGecko API", url: "https://www.coingecko.com/en/api", detail: `On-chain data powered by CoinGecko API (${plan === "pro" ? "paid plan" : "Demo plan"})` };
}

/**
 * Each token's on-chain price, summed reserves, 24h volume and change, as
 * CoinGecko's decimal strings — one request for every address asked (up to
 * the plan's 30). Throws a CoinGeckoError when the read fails, so the caller
 * can tell "CoinGecko is down" from "CoinGecko has no price for this".
 *
 * `include_inactive_source=true` is what makes CoinGecko send
 * `last_trade_timestamp` — without it every price would carry only the time
 * Elyra fetched it, and a pool silent for an hour would read as fresh. It
 * also lets a token with no active top pool be priced from its most recent
 * swap (up to a year back); that price then carries its real, old time and
 * Exit Watch calls it stale rather than missing. Checked live 2026-12-08.
 */
export async function coingeckoOnchainTokenData(
  network: "solana",
  addresses: readonly string[],
): Promise<{ tokens: Map<string, OnchainTokenData>; fetchedAt: string }> {
  const cfg = config();
  const asked = [...new Set(addresses)].sort().slice(0, ONCHAIN_CHUNK);
  if (asked.length === 0) return { tokens: new Map(), fetchedAt: new Date().toISOString() };
  const result = await shared(`cg:onchain-data:${cfg.plan}:${network}:${tag(asked)}`, cfg.ttl.onchain, async () =>
    get(
      "onchain",
      `${cfg.onchainBase}/simple/networks/${network}/token_price/${asked.map(encodeURIComponent).join(",")}?include_total_reserve_in_usd=true&include_24hr_vol=true&include_24hr_price_change=true&include_inactive_source=true`,
      cfg.headers,
    ),
  );
  return { tokens: parseOnchainTokenData(result.value, asked, result.fetchedAt), fetchedAt: result.fetchedAt };
}

/** The token's top pools, as CoinGecko ranks them (liquidity and 24h volume), first page. Throws a CoinGeckoError when the read fails. */
export async function coingeckoTokenPools(network: "solana", address: string): Promise<{ pools: OnchainPool[]; fetchedAt: string }> {
  const cfg = config();
  const result = await shared(`cg:pools:${cfg.plan}:${network}:${address}`, cfg.ttl.onchain, async () =>
    get("onchain", `${cfg.onchainBase}/networks/${network}/tokens/${encodeURIComponent(address)}/pools?include=dex&page=1`, cfg.headers),
  );
  return { pools: parseTokenPools(result.value, network), fetchedAt: result.fetchedAt };
}

/** Events change slowly next to prices; a minute keeps a busy page to one request per pool. */
const LIQUIDITY_EVENTS_TTL_SECONDS = 60;
const LIQUIDITY_EVENTS_PER_PAGE = 20;

/**
 * A pool's most recent liquidity adds and removes, newest first, one page.
 * Paid plans only — on a Demo or keyless key this throws `plan` without
 * asking, since CoinGecko would refuse. A pool on a DEX CoinGecko does not
 * record answers 400 (`upstream`, status 400). Throws a CoinGeckoError
 * when the read fails.
 */
export async function coingeckoLiquidityEvents(
  network: "solana",
  pool: string,
): Promise<{ events: LiquidityEvent[]; more: boolean; fetchedAt: string }> {
  const cfg = config();
  if (cfg.plan !== "pro") throw new CoinGeckoError("plan", "Liquidity events need a paid CoinGecko plan (Analyst or above).");
  const result = await shared(`cg:liquidity:${network}:${pool}`, LIQUIDITY_EVENTS_TTL_SECONDS, async () =>
    get(
      "liquidity_events",
      `${cfg.onchainBase}/networks/${network}/pools/${encodeURIComponent(pool)}/liquidity_events?per_page=${LIQUIDITY_EVENTS_PER_PAGE}`,
      cfg.headers,
    ),
  );
  const page = parseLiquidityEvents(result.value, network);
  return { events: page.events, more: page.nextCursor !== null, fetchedAt: result.fetchedAt };
}

/* ---------------------------------------------------------------------------
   Market data for any coin — the agent's token analysis
--------------------------------------------------------------------------- */

const SEARCH_TTL_SECONDS = 24 * 60 * 60;
const MARKETS_TTL_SECONDS = 120;

/**
 * The coin a ticker means: the one `COINGECKO_IDS` matched to Pyth's feed of
 * that ticker, else the best-ranked coin with exactly that symbol, or null.
 */
export async function coingeckoIdFor(symbol: string): Promise<{ id: string; name: string; rank: number | null } | null> {
  const key = symbol.trim().toUpperCase();
  const mapped = COINGECKO_IDS[`Crypto.${key}/USD`];
  if (mapped !== undefined) return { id: mapped, name: key, rank: null };
  const cfg = config();
  const result = await shared(`cg:search:${key}`, SEARCH_TTL_SECONDS, async () =>
    pickCoinId(await get("search", `${cfg.base}/search?query=${encodeURIComponent(key)}`, cfg.headers), key),
  );
  return result.value;
}

/** Market data for coins by CoinGecko id, in the order asked. */
export async function coingeckoMarkets(ids: readonly string[]): Promise<CoinMarket[]> {
  const unique = [...new Set(ids)].slice(0, 25);
  if (unique.length === 0) return [];
  const cfg = config();
  const result = await shared(`cg:markets:${unique.join(",")}`, MARKETS_TTL_SECONDS, async () =>
    parseCoinMarkets(
      await get("markets", `${cfg.base}/coins/markets?vs_currency=usd&ids=${unique.map(encodeURIComponent).join(",")}&price_change_percentage=24h,7d`, cfg.headers),
    ),
  );
  const byId = new Map(result.value.map((coin) => [coin.id, coin]));
  return unique.map((id) => byId.get(id)).filter((coin): coin is CoinMarket => coin !== undefined);
}
