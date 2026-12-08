import { COINGECKO_IDS } from "@/lib/market/coingecko/ids";
import type { CoinGeckoQuote } from "@/lib/market/coingecko/parse";
import { isStale } from "@/lib/market/priceSource";
import type { PriceSource, PythPrice } from "@/lib/market/pyth/types";

/* ---------------------------------------------------------------------------
   Which source prices each asset. Pure — the server reads the sources
   (lib/market/prices.ts) and this decides, so the order is tested directly.

   CoinGecko is the price of record. For each asset, in order:

     1. CoinGecko's price, when the asset is one of Pyth's crypto feeds in
        dollars that `COINGECKO_IDS` maps to a coin, CoinGecko's row names
        that same ticker, and the price is fresh (`isStale`).
     2. Pyth's own price.
     3. A stand-in for a feed Pyth's plan refuses (Yahoo, or an exchange) —
        decided by the caller, which asks for those only after this.
     4. CoinGecko's stale price, with its own timestamp, rather than nothing:
        the screen shows its age and calls it stale.

   Equities, FX, metals, commodities and indices are not coins: CoinGecko has
   no equivalent price for them, so they go straight to Pyth (and Yahoo).

   A row keeps the one source that priced it. Pyth's EMA rides on a CoinGecko
   row when Pyth also answered — the EMA is a Pyth statistic CoinGecko does
   not publish, and the Signals widget names it as Pyth's. Pyth's confidence
   and publisher count describe Pyth's price, so a CoinGecko row carries
   neither.
--------------------------------------------------------------------------- */

export interface RecordAsset {
  id: number;
  symbol: string;
  pythSymbol: string;
  assetType: string;
  quoteCurrency: string;
}

/** The 24h window beside a price, and where it came from. */
export interface RecordStats {
  change24hPct: number | null;
  high24h: number | null;
  low24h: number | null;
  volume24h: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  source: PriceSource;
}

/** The CoinGecko coin a catalogue asset is, or null — only Pyth's dollar crypto feeds are coins. */
export function coingeckoIdOf(asset: Pick<RecordAsset, "pythSymbol" | "assetType" | "quoteCurrency">): string | null {
  if (asset.assetType !== "crypto" || asset.quoteCurrency !== "USD") return null;
  return COINGECKO_IDS[asset.pythSymbol] ?? null;
}

/** "Crypto.SOL/USD" → "SOL": the ticker CoinGecko's row must report for the match to stand. */
export function feedTicker(pythSymbol: string): string | null {
  return /^Crypto\.([A-Z0-9]+)\/USD$/.exec(pythSymbol)?.[1] ?? null;
}

/** CoinGecko's quote for an asset, only when its row reports the feed's own ticker. */
export function quoteFor(asset: RecordAsset, quotes: ReadonlyMap<string, CoinGeckoQuote>): CoinGeckoQuote | null {
  const id = coingeckoIdOf(asset);
  if (id === null) return null;
  const quote = quotes.get(id);
  if (quote === undefined) return null;
  /* The id table was checked when it was generated; this checks it again
     against what CoinGecko says today, so a reassigned id cannot price the
     wrong coin. */
  return quote.symbol === feedTicker(asset.pythSymbol) ? quote : null;
}

/** A CoinGecko quote in the shape every price takes. */
export function coingeckoPrice(asset: RecordAsset, quote: CoinGeckoQuote, pyth: PythPrice | undefined): PythPrice {
  const pythOwn = pyth !== undefined && (pyth.source === undefined || pyth.source === "pyth");
  return {
    id: asset.id,
    symbol: asset.symbol,
    price: quote.priceUsd,
    confidence: 0,
    emaPrice: pythOwn ? pyth.emaPrice : 0,
    bestBid: null,
    bestAsk: null,
    publisherCount: 0,
    /* Coins trade around the clock. */
    marketSession: "regular",
    publishedAt: quote.updatedAt,
    source: "coingecko",
  };
}

export function coingeckoStats(quote: CoinGeckoQuote): RecordStats {
  return {
    change24hPct: quote.change24hPct,
    high24h: quote.high24h,
    low24h: quote.low24h,
    volume24h: quote.volume24hUsd,
    marketCapUsd: quote.marketCapUsd,
    fdvUsd: quote.fdvUsd,
    source: "coingecko",
  };
}

export interface RecordResult {
  prices: PythPrice[];
  /** 24h fields from CoinGecko, for the rows CoinGecko priced. */
  stats: Map<number, RecordStats>;
  /** Asked, and priced by neither CoinGecko nor Pyth: the caller may find a stand-in. */
  unpriced: number[];
  /** CoinGecko's stale prices, held back in case a stand-in is fresher; used last. */
  stale: Map<number, PythPrice>;
}

/** Steps 1, 2 and the stale hold-back of the order above. */
export function priceOfRecord(input: {
  ids: readonly number[];
  assets: ReadonlyMap<number, RecordAsset>;
  coingecko: ReadonlyMap<string, CoinGeckoQuote>;
  /** Pyth's answers. A stand-in among them is Pyth's own fallback and loses to a fresh CoinGecko price. */
  pyth: readonly PythPrice[];
  now: number;
}): RecordResult {
  const pythById = new Map(input.pyth.map((row) => [row.id, row]));
  const prices: PythPrice[] = [];
  const stats = new Map<number, RecordStats>();
  const unpriced: number[] = [];
  const stale = new Map<number, PythPrice>();

  for (const id of input.ids) {
    const asset = input.assets.get(id);
    const pyth = pythById.get(id);
    const quote = asset === undefined ? null : quoteFor(asset, input.coingecko);
    if (asset !== undefined && quote !== null) {
      const row = coingeckoPrice(asset, quote, pyth);
      if (!isStale("coingecko", quote.updatedAt, input.now)) {
        prices.push(row);
        stats.set(id, coingeckoStats(quote));
        continue;
      }
      stale.set(id, row);
    }
    if (pyth !== undefined) {
      prices.push(pyth);
      continue;
    }
    unpriced.push(id);
  }
  return { prices, stats, unpriced, stale };
}

/** Step 4: a stale CoinGecko price for whatever a stand-in did not cover. */
export function withStale(result: RecordResult, standIns: readonly PythPrice[]): PythPrice[] {
  const covered = new Set(standIns.map((row) => row.id));
  const leftover = result.unpriced.filter((id) => !covered.has(id)).flatMap((id) => {
    const row = result.stale.get(id);
    return row === undefined ? [] : [row];
  });
  return [...result.prices, ...standIns, ...leftover];
}
