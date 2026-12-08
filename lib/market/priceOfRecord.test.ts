import { describe, expect, it } from "vitest";
import type { CoinGeckoQuote } from "@/lib/market/coingecko/parse";
import { coingeckoIdOf, priceOfRecord, quoteFor, withStale, type RecordAsset } from "@/lib/market/priceOfRecord";
import type { PythPrice } from "@/lib/market/pyth/types";

/* The price-of-record order: CoinGecko first while fresh, Pyth where
   CoinGecko is missing, stale or has no equivalent, a stand-in only for what
   neither priced, and a stale CoinGecko price last — each row naming the one
   source that priced it and that source's own time. */

const NOW = Date.parse("2026-12-08T14:06:00.000Z");
const FRESH = "2026-12-08T14:05:00.000Z";
const STALE = "2026-12-08T13:50:00.000Z";

const SOL: RecordAsset = { id: 1, symbol: "SOL", pythSymbol: "Crypto.SOL/USD", assetType: "crypto", quoteCurrency: "USD" };
const BTC: RecordAsset = { id: 2, symbol: "BTC", pythSymbol: "Crypto.BTC/USD", assetType: "crypto", quoteCurrency: "USD" };
const AAPL: RecordAsset = { id: 3, symbol: "AAPL", pythSymbol: "Equity.US.AAPL/USD", assetType: "equity", quoteCurrency: "USD" };
const UNMAPPED: RecordAsset = { id: 4, symbol: "ZZZ", pythSymbol: "Crypto.ZZZ/USD", assetType: "crypto", quoteCurrency: "USD" };
const ASSETS = new Map([SOL, BTC, AAPL, UNMAPPED].map((asset) => [asset.id, asset]));

const cg = (id: string, symbol: string, extra: Partial<CoinGeckoQuote> = {}): CoinGeckoQuote => ({
  id,
  symbol,
  name: id,
  priceUsd: 140,
  change24hPct: 2.5,
  high24h: 145,
  low24h: 135,
  volume24hUsd: 3e9,
  marketCapUsd: 7e10,
  fdvUsd: 8e10,
  circulatingSupply: 5e8,
  totalSupply: 6e8,
  maxSupply: null,
  updatedAt: FRESH,
  ...extra,
});

const pyth = (id: number, symbol: string, extra: Partial<PythPrice> = {}): PythPrice => ({
  id,
  symbol,
  price: 139.5,
  confidence: 0.07,
  emaPrice: 138.9,
  bestBid: null,
  bestAsk: null,
  publisherCount: 31,
  marketSession: "regular",
  publishedAt: "2026-12-08T14:05:59.000Z",
  ...extra,
});

describe("coingeckoIdOf", () => {
  it("maps only Pyth's dollar crypto feeds to a CoinGecko coin", () => {
    expect(coingeckoIdOf(SOL)).toBe("solana");
    expect(coingeckoIdOf(AAPL)).toBeNull();
    expect(coingeckoIdOf({ ...SOL, quoteCurrency: "EUR" })).toBeNull();
    expect(coingeckoIdOf(UNMAPPED)).toBeNull();
  });
});

describe("quoteFor", () => {
  it("refuses a quote whose symbol is not the feed's ticker, so a reassigned id cannot price the wrong coin", () => {
    expect(quoteFor(SOL, new Map([["solana", cg("solana", "SOL")]]))).not.toBeNull();
    expect(quoteFor(SOL, new Map([["solana", cg("solana", "SOLX")]]))).toBeNull();
  });
});

describe("priceOfRecord", () => {
  it("prices a coin from CoinGecko first, with CoinGecko's own time and its 24h window", () => {
    const result = priceOfRecord({
      ids: [1],
      assets: ASSETS,
      coingecko: new Map([["solana", cg("solana", "SOL")]]),
      pyth: [pyth(1, "SOL")],
      now: NOW,
    });
    expect(result.prices).toEqual([
      expect.objectContaining({ id: 1, price: 140, source: "coingecko", publishedAt: FRESH }),
    ]);
    expect(result.stats.get(1)).toMatchObject({ change24hPct: 2.5, volume24h: 3e9, marketCapUsd: 7e10, fdvUsd: 8e10, source: "coingecko" });
    expect(result.unpriced).toEqual([]);
  });

  it("keeps Pyth's EMA beside a CoinGecko price, but never Pyth's confidence or publisher count", () => {
    const [row] = priceOfRecord({
      ids: [1],
      assets: ASSETS,
      coingecko: new Map([["solana", cg("solana", "SOL")]]),
      pyth: [pyth(1, "SOL")],
      now: NOW,
    }).prices;
    expect(row).toMatchObject({ emaPrice: 138.9, confidence: 0, publisherCount: 0 });
  });

  it("does not take an EMA from a stand-in, which has none of its own", () => {
    const [row] = priceOfRecord({
      ids: [1],
      assets: ASSETS,
      coingecko: new Map([["solana", cg("solana", "SOL")]]),
      pyth: [pyth(1, "SOL", { source: "binance", emaPrice: 139 })],
      now: NOW,
    }).prices;
    expect(row.emaPrice).toBe(0);
  });

  it("falls back to Pyth where CoinGecko has no price, naming Pyth", () => {
    const result = priceOfRecord({ ids: [2], assets: ASSETS, coingecko: new Map(), pyth: [pyth(2, "BTC", { price: 91_000 })], now: NOW });
    expect(result.prices).toEqual([expect.objectContaining({ id: 2, price: 91_000 })]);
    expect(result.prices[0].source).toBeUndefined();
    expect(result.stats.has(2)).toBe(false);
  });

  it("falls back to Pyth when CoinGecko's price is stale, and holds the stale one back", () => {
    const result = priceOfRecord({
      ids: [1],
      assets: ASSETS,
      coingecko: new Map([["solana", cg("solana", "SOL", { updatedAt: STALE })]]),
      pyth: [pyth(1, "SOL")],
      now: NOW,
    });
    expect(result.prices).toEqual([expect.objectContaining({ id: 1, price: 139.5 })]);
    expect(result.prices[0].source).toBeUndefined();
    expect(result.stale.get(1)).toMatchObject({ source: "coingecko", publishedAt: STALE });
    expect(result.stats.has(1)).toBe(false);
  });

  it("sends an equity straight to Pyth: CoinGecko has no equivalent", () => {
    const result = priceOfRecord({ ids: [3], assets: ASSETS, coingecko: new Map(), pyth: [pyth(3, "AAPL", { price: 231 })], now: NOW });
    expect(result.prices).toEqual([expect.objectContaining({ id: 3, price: 231 })]);
  });

  it("lists what neither priced, for the caller's stand-ins", () => {
    const result = priceOfRecord({ ids: [2, 3, 99], assets: ASSETS, coingecko: new Map(), pyth: [], now: NOW });
    expect(result.prices).toEqual([]);
    expect(result.unpriced).toEqual([2, 3, 99]);
  });
});

describe("withStale", () => {
  const staleOnly = () =>
    priceOfRecord({
      ids: [1, 2],
      assets: ASSETS,
      coingecko: new Map([
        ["solana", cg("solana", "SOL", { updatedAt: STALE })],
        ["bitcoin", cg("bitcoin", "BTC", { updatedAt: STALE, priceUsd: 90_500 })],
      ]),
      pyth: [],
      now: NOW,
    });

  it("prefers a stand-in to a stale CoinGecko price", () => {
    const prices = withStale(staleOnly(), [pyth(1, "SOL", { source: "binance", price: 139.8 })]);
    expect(prices.find((row) => row.id === 1)).toMatchObject({ source: "binance", price: 139.8 });
  });

  it("uses a stale CoinGecko price, with its real time, rather than nothing", () => {
    const prices = withStale(staleOnly(), []);
    expect(prices).toEqual([
      expect.objectContaining({ id: 1, source: "coingecko", publishedAt: STALE }),
      expect.objectContaining({ id: 2, source: "coingecko", price: 90_500, publishedAt: STALE }),
    ]);
  });
});
