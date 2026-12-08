import type { MarkSource, PriceSource } from "@/lib/market/pyth/types";

/* ---------------------------------------------------------------------------
   Where a price came from, in words, and how old it may be before it is
   stale. Pure — the server's fallback and the screen's "stale" badge read the
   same numbers, so the two can never disagree about whether a price is fresh.

   CoinGecko is Elyra's price of record (lib/market/prices.ts). It refreshes
   a coin every 20 seconds on a paid plan and every 60 on Demo, and the time
   it reports is when it last updated the coin. A CoinGecko price older than
   three minutes has missed several of its own refreshes; the server then
   prefers Pyth's, and the screen calls a price that old stale. Every other
   source is a live feed or a last trade, stale after a minute.
--------------------------------------------------------------------------- */

/** Each price source's own name, untranslated. */
export const PRICE_SOURCE_NAME: Record<PriceSource, string> = {
  coingecko: "CoinGecko",
  pyth: "Pyth",
  yahoo: "Yahoo Finance",
  binance: "Binance",
  okx: "OKX",
  hyperliquid: "Hyperliquid",
};

/** The same, for what marked a wallet holding. */
export const MARK_SOURCE_NAME: Record<MarkSource, string> = { ...PRICE_SOURCE_NAME, jupiter: "Jupiter", robinhood: "Robinhood" };

/** CoinGecko's attribution asks for its name with a link to it wherever its data is shown. */
export const COINGECKO_URL = "https://www.coingecko.com";

export const COINGECKO_STALE_MS = 3 * 60_000;
const LIVE_STALE_MS = 60_000;

/** How old a price from this source may be before it is stale. */
export function staleAfterMs(source: PriceSource | undefined): number {
  return source === "coingecko" ? COINGECKO_STALE_MS : LIVE_STALE_MS;
}

/** True when a price published at `publishedAt` is older than its source allows. */
export function isStale(source: PriceSource | undefined, publishedAt: string, now: number): boolean {
  const at = Date.parse(publishedAt);
  return !Number.isFinite(at) || now - at > staleAfterMs(source);
}

/** The source a row names, with an absent one read as Pyth — rows written before sources were named are Pyth's. */
export function sourceOf(row: { source?: PriceSource }): PriceSource {
  return row.source ?? "pyth";
}

/** The distinct sources behind a set of rows, CoinGecko first, as names. */
export function sourceNames(rows: Iterable<{ source?: PriceSource }>): string[] {
  const seen = new Set<PriceSource>();
  for (const row of rows) seen.add(sourceOf(row));
  const order = Object.keys(PRICE_SOURCE_NAME) as PriceSource[];
  return order.filter((source) => seen.has(source)).map((source) => PRICE_SOURCE_NAME[source]);
}
