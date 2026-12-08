import "server-only";

import { TTL, cached } from "@/lib/market/cache";
import { changeFor, yahooSymbol } from "@/lib/market/pyth/yahoo";
import * as router from "@/lib/market/router";
import type { PriceSource, PythAsset } from "@/lib/market/pyth/types";

/* ---------------------------------------------------------------------------
   24h change, for the rows CoinGecko did not price.

   Where CoinGecko is the price of record it supplies the 24h window too
   (lib/market/prices.ts), and this is not asked. For the rest: Pyth's price
   endpoint publishes the current price, a confidence interval and an EMA —
   it has no 24h window, and the historical channel this key can reach returns
   nothing. So the change figure comes from the exchange sources this app
   already talks to (Binance, OKX, Hyperliquid), which publish a real 24h
   ticker.

   Price and change therefore have different origins, which is only sound
   because they agree: spot-checked against Pyth at the same moment, Binance
   was within 0.05% on both SOL and BTC. The change is a percentage over a
   window, so a difference that small does not move it meaningfully.

   Everything else — equities, metals, FX, commodities — comes from Yahoo's
   chart endpoint, against the previous close, which is what "change" means
   for an instrument whose market closes overnight.

   Anything neither source covers stays null and shows a dash. That is the
   "24h change if available" case, reported honestly rather than computed from
   a price this app has not actually observed for 24 hours.
--------------------------------------------------------------------------- */

/** Crypto goes to the exchanges, which publish a true rolling 24h window. */
function isCrypto(asset: PythAsset): boolean {
  return asset.assetType === "crypto";
}

/** Longer than the price TTL: a previous close does not move intraday. */
const NON_CRYPTO_TTL_SECONDS = 300;

/** Yahoo takes one symbol per request, so these run concurrently and cache. */
async function nonCryptoChanges(assets: PythAsset[]): Promise<Map<number, number>> {
  const targets: Array<{ id: number; yahoo: string }> = [];
  for (const asset of assets) {
    const yahoo = yahooSymbol(asset);
    if (yahoo) targets.push({ id: asset.id, yahoo });
  }
  if (targets.length === 0) return new Map();

  const settled = await Promise.allSettled(
    targets.map(async (target) => {
      const result = await cached(
        `change:yahoo:${target.yahoo}`,
        NON_CRYPTO_TTL_SECONDS,
        () => changeFor(target.yahoo),
      );
      return { id: target.id, change: result.value };
    }),
  );

  const byId = new Map<number, number>();
  for (const outcome of settled) {
    if (outcome.status !== "fulfilled") continue;
    /* One symbol Yahoo does not know must not cost the others theirs. */
    if (outcome.value.change === null) continue;
    byId.set(outcome.value.id, outcome.value.change);
  }
  return byId;
}

/** One feed's 24h window. Only the change is known for non-crypto. */
export interface DayStats {
  change24hPct: number;
  high24h: number | null;
  low24h: number | null;
  /** Quote currency, as the exchange reports it. */
  volume24h: number | null;
  /** The exchange that published the window, or Yahoo for a previous close. */
  source: PriceSource;
}

/**
 * 24h change per feed id — plus, for crypto, the range and volume from the
 * same exchange ticker, which used to be fetched and then dropped. Never
 * throws: a source outage costs these columns, not the prices beside them.
 */
export async function dayStatsForAssets(
  assets: PythAsset[],
): Promise<Map<number, DayStats>> {
  const crypto = assets.filter(isCrypto);
  const rest = assets.filter((asset) => !isCrypto(asset));

  const cryptoChanges = (async (): Promise<Map<number, DayStats>> => {
    if (crypto.length === 0) return new Map<number, DayStats>();
    const symbols = [...new Set(crypto.map((asset) => asset.symbol))].sort();

    try {
      const result = await cached(`change24h:${symbols.join(",")}`, TTL.price, () =>
        router.snapshots(symbols),
      );
      const bySymbol = new Map(result.value.map((row) => [row.symbol, row]));

      const byId = new Map<number, DayStats>();
      for (const asset of crypto) {
        const row = bySymbol.get(asset.symbol);
        if (row === undefined) continue;
        byId.set(asset.id, {
          change24hPct: row.change24hPct,
          high24h: positive(row.high24h),
          low24h: positive(row.low24h),
          volume24h: positive(row.volume24h),
          source: row.source,
        });
      }
      return byId;
    } catch {
      /* Every exchange refused. Prices still render; the change column shows
         a dash, which is accurate — this app does not know the figure. */
      return new Map<number, DayStats>();
    }
  })();

  /* The two sources are independent: one being down must not blank the other
     half of the watchlist. */
  const [fromExchanges, fromYahoo] = await Promise.all([
    cryptoChanges,
    nonCryptoChanges(rest).catch(() => new Map<number, number>()),
  ]);

  const out = new Map<number, DayStats>(fromExchanges);
  for (const [id, change24hPct] of fromYahoo) {
    out.set(id, { change24hPct, high24h: null, low24h: null, volume24h: null, source: "yahoo" });
  }
  return out;
}

/** A source that has no figure reports 0; that is "unknown", not zero. */
function positive(value: number): number | null {
  return Number.isFinite(value) && value > 0 ? value : null;
}
