import "server-only";

import { catalogue, pythConfigured } from "@/lib/market/pyth/catalog";
import { pricesForIds as pythPricesForIds, standInsForRefused } from "@/lib/market/pyth/client";
import { PythError, type PythPrice } from "@/lib/market/pyth/types";
import { coingeckoIdOf, priceOfRecord, withStale, type RecordAsset, type RecordStats } from "@/lib/market/priceOfRecord";
import { CoinGeckoError, coingeckoQuotes } from "@/lib/providers/coingecko";
import type { CoinGeckoQuote } from "@/lib/market/coingecko/parse";

/* ---------------------------------------------------------------------------
   Elyra's price of record.

   CoinGecko first, for every coin it prices; Pyth where CoinGecko's price is
   missing, stale or not a thing it carries (a share, an index, FX, a metal);
   then Pyth's stand-ins (Yahoo for those, an exchange for a coin Pyth's plan
   refuses). The order is lib/market/priceOfRecord.ts, which is pure and
   tested; this module only reads the sources.

   Every row says which source priced it (`source`) and when that source last
   updated it (`publishedAt`, the source's own time), and every surface that
   shows a price names both. Every caller prices through here — the
   watchlist, the chart, wallets on every network, alerts, the events feed,
   tokenized stocks, the agent — never through a provider directly.

   Both sources are asked at once. CoinGecko's answer is cached for its own
   refresh period, so it is usually instant; Pyth's is needed anyway for
   everything CoinGecko does not price and for its EMA, which the Signals
   widget reads beside a CoinGecko price.

   Pyth's catalogue is still the list of assets Elyra knows: an asset's id,
   ticker, name and chart symbol come from it, whoever prices it.
--------------------------------------------------------------------------- */

export interface RecordedPrices {
  prices: PythPrice[];
  /** CoinGecko's 24h window, for the rows CoinGecko priced. */
  stats: Map<number, RecordStats>;
}

/** Current prices, and CoinGecko's 24h window, for a list of feed ids. */
export async function pricesWithStats(ids: readonly number[]): Promise<RecordedPrices> {
  const unique = [...new Set(ids)].filter((id) => Number.isInteger(id) && id > 0);
  if (unique.length === 0) return { prices: [], stats: new Map() };

  const { byId } = await catalogue();
  const assets = new Map<number, RecordAsset>();
  for (const id of unique) {
    const asset = byId.get(id);
    if (asset !== undefined) assets.set(id, asset);
  }
  const coinIds = [...new Set([...assets.values()].map(coingeckoIdOf).filter((id): id is string => id !== null))];

  const [coingecko, pyth] = await Promise.allSettled([
    coinIds.length === 0 ? Promise.resolve({ quotes: new Map<string, CoinGeckoQuote>(), fetchedAt: null }) : coingeckoQuotes(coinIds),
    pythConfigured() ? pythPricesForIds(unique, { standIns: false }) : Promise.resolve<PythPrice[]>([]),
  ]);

  const result = priceOfRecord({
    ids: unique,
    assets,
    coingecko: coingecko.status === "fulfilled" ? coingecko.value.quotes : new Map(),
    pyth: pyth.status === "fulfilled" ? pyth.value : [],
    now: Date.now(),
  });
  const standIns = result.unpriced.length > 0 && pythConfigured() ? await standInsForRefused(result.unpriced) : [];
  const prices = withStale(result, standIns);

  /* Nothing to show: report why, so a caller can tell "the sources are down"
     from "these assets have no price". */
  if (prices.length === 0) {
    if (pyth.status === "rejected") throw pyth.reason;
    if (coingecko.status === "rejected") {
      const reason = coingecko.reason;
      throw new PythError("upstream", reason instanceof CoinGeckoError || reason instanceof Error ? reason.message : "CoinGecko failed and Pyth is not configured.");
    }
  }
  return { prices, stats: result.stats };
}

/** Current prices for a list of feed ids. */
export async function pricesForIds(ids: readonly number[]): Promise<PythPrice[]> {
  return (await pricesWithStats(ids)).prices;
}

/** Current prices by ticker. Unknown tickers are simply absent from the result. */
export async function pricesForSymbols(symbols: readonly string[]): Promise<PythPrice[]> {
  const { bySymbol } = await catalogue();
  const ids: number[] = [];
  for (const symbol of symbols) {
    const asset = bySymbol.get(symbol.trim().toUpperCase());
    if (asset) ids.push(asset.id);
  }
  return pricesForIds(ids);
}

/** One price, or null when the symbol has no feed. */
export async function priceForSymbol(symbol: string): Promise<PythPrice | null> {
  const prices = await pricesForSymbols([symbol]);
  return prices[0] ?? null;
}
