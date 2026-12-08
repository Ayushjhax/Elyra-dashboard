import "server-only";

import { integer, oneOf, symbol, symbols } from "@/lib/agent/tools/args";
import type { RegisteredTool } from "@/lib/agent/tools/registry";
import { TTL, cached } from "@/lib/market/cache";
import { summarise } from "@/lib/market/indicators";
import { assetsBySymbols, pythConfigured } from "@/lib/market/pyth/catalog";
import { pricesWithStats } from "@/lib/market/prices";
import * as router from "@/lib/market/router";
import { INTERVAL_MS } from "@/lib/market/types";
import type { Interval } from "@/lib/types";

/* ---------------------------------------------------------------------------
   Market tools. All read-only.

   Every one returns `fetchedAt` and the source it came from. The system
   prompt requires the agent to cite the numbers it pulled and to say when
   data is stale, and it cannot do either unless the tools tell it.
--------------------------------------------------------------------------- */

const INTERVALS: readonly Interval[] = [
  "1m",
  "5m",
  "15m",
  "1H",
  "4H",
  "1D",
  "1W",
];

export const getMarketSnapshot: RegisteredTool = {
  def: {
    name: "get_market_snapshot",
    description:
      "Current price for one or more assets from Elyra's price of record — " +
      "CoinGecko for coins, Pyth Network where CoinGecko has no fresh price " +
      "and for equities, metals, commodities, FX and indices — plus 24h " +
      "change, 24h high/low and 24h volume (CoinGecko's where it priced the " +
      "coin, else the exchanges') and the perp mark price where an exchange " +
      "lists the asset. Every row names its sources and when the price was " +
      "last updated. Batches into a single upstream request, so ask for " +
      "every symbol you need at once rather than calling this repeatedly.",
    parameters: {
      type: "object",
      properties: {
        symbols: {
          type: "array",
          description:
            'Bare tickers, e.g. ["SOL","BTC","XAU","TSLA"]. Not "SOL-PERP".',
          items: { type: "string" },
        },
      },
      required: ["symbols"],
    },
  },

  /**
   * The price of record, as the dashboard shows it: an agent citing a
   * different number would contradict the screen the operator is reading.
   * CoinGecko's 24h window rides with a price it supplied; for the rest the
   * exchange snapshot supplies the window for the crypto it lists.
   */
  async execute(args) {
    const wanted = symbols(args, "symbols");

    const exchange = cached(`snapshot:${wanted.join(",")}`, TTL.price, () =>
      router.snapshots(wanted),
    ).catch(() => null);

    const assets = pythConfigured() ? await assetsBySymbols(wanted).catch(() => []) : [];
    const [exchangeResult, recorded] = await Promise.all([
      exchange,
      assets.length > 0
        ? pricesWithStats(assets.map((asset) => asset.id)).catch(() => ({ prices: [], stats: new Map() }))
        : Promise.resolve({ prices: [], stats: new Map() }),
    ]);

    const byName = new Map(assets.map((asset) => [asset.symbol, asset]));
    const recordBySymbol = new Map(recorded.prices.map((row) => [row.symbol, row]));
    const exchangeBySymbol = new Map(
      (exchangeResult?.value ?? []).map((row) => [row.symbol, row]),
    );

    const rows = [];
    for (const symbolName of wanted) {
      const key = symbolName.toUpperCase();
      const fromRecord = recordBySymbol.get(key);
      const fromExchange = exchangeBySymbol.get(key);
      if (!fromRecord && !fromExchange) continue;
      const stats = fromRecord === undefined ? undefined : recorded.stats.get(fromRecord.id);
      const pythOwn = fromRecord !== undefined && (fromRecord.source ?? "pyth") === "pyth";

      rows.push({
        symbol: key,
        name: byName.get(key)?.name ?? null,
        assetType: byName.get(key)?.assetType ?? null,
        /* The price of record wins where it has the asset. */
        price: fromRecord?.price ?? fromExchange?.price ?? null,
        priceSource: fromRecord ? (fromRecord.source ?? "pyth") : (fromExchange?.source ?? null),
        /* When the source last updated the price — its own time, for saying how old it is. */
        priceAt: fromRecord?.publishedAt ?? fromExchange?.fetchedAt ?? null,
        /* Pyth's own statistics, only on a price Pyth supplied. */
        confidence: pythOwn ? fromRecord.confidence : null,
        publisherCount: pythOwn ? fromRecord.publisherCount : null,
        marketSession: fromRecord?.marketSession ?? null,
        /* The 24h window. Null means no source listed this asset — say so
           rather than inferring a move. */
        change24hPct: stats?.change24hPct ?? fromExchange?.change24hPct ?? null,
        high24h: stats !== undefined ? stats.high24h : (fromExchange?.high24h ?? null),
        low24h: stats !== undefined ? stats.low24h : (fromExchange?.low24h ?? null),
        volume24h: stats !== undefined ? stats.volume24h : (fromExchange?.volume24h ?? null),
        marketCapUsd: stats?.marketCapUsd ?? null,
        fdvUsd: stats?.fdvUsd ?? null,
        markPrice: fromExchange?.markPrice ?? null,
        statsSource: stats !== undefined ? "coingecko" : (fromExchange?.source ?? null),
        markSource: fromExchange?.markPrice != null ? fromExchange.source : null,
      });
    }

    const found = new Set(rows.map((row) => row.symbol));

    return {
      fetchedAt: exchangeResult?.fetchedAt ?? new Date().toISOString(),
      servedFromCache: exchangeResult?.hit ?? false,
      symbols: rows,
      /* Named explicitly so the agent reports the gap rather than silently
         answering about the symbols that happened to work. */
      unavailable: wanted.filter((entry) => !found.has(entry.toUpperCase())),
      /* Stated so the agent can attribute the figure it cites. */
      note:
        "price comes from the source named in priceSource (CoinGecko is " +
        "Elyra's price of record; Pyth where it had no fresh price) and was " +
        "last updated at priceAt; the 24h fields come from statsSource and " +
        "are null when no source has them; markPrice is the perp venue's in " +
        "markSource. Cite the source and its time with any figure.",
    };
  },
};

export const getOhlcvSummary: RegisteredTool = {
  def: {
    name: "get_ohlcv_summary",
    description:
      "Computed summary of a candle series: window open/high/low/close, " +
      "SMA 20 and 50, RSI 14, ATR 14, latest volume against its 20-period " +
      "average, the range high and low with the timestamps they printed, and " +
      "at most 20 downsampled candles. Indicators are null when there is not " +
      "enough history to compute them honestly.",
    parameters: {
      type: "object",
      properties: {
        symbol: { type: "string", description: 'Bare ticker, e.g. "SOL".' },
        interval: {
          type: "string",
          description: "Candle interval.",
          enum: [...INTERVALS],
        },
        lookback: {
          type: "integer",
          description:
            "How many candles to analyse. Defaults to 200, capped at 500.",
        },
      },
      required: ["symbol", "interval"],
    },
  },

  async execute(args) {
    const ticker = symbol(args);
    const interval = oneOf(args, "interval", INTERVALS, "1H");
    const lookback = integer(args, "lookback", {
      min: 20,
      max: 500,
      fallback: 200,
    });

    const key = `${ticker}:ohlcv:${interval}:${lookback}`;
    const result = await cached(key, TTL.candles, async () => {
      const candles = await router.candles(ticker, interval, lookback);
      return summarise(ticker, interval, candles);
    });

    if (result.value === null) {
      return {
        symbol: ticker,
        interval,
        error: "No candles returned for this symbol and interval.",
      };
    }

    return {
      fetchedAt: result.fetchedAt,
      servedFromCache: result.hit,
      windowHours: (INTERVAL_MS[interval] * result.value.candlesAnalysed) / 3_600_000,
      ...result.value,
    };
  },
};

export const getFundingRate: RegisteredTool = {
  def: {
    name: "get_funding_rate",
    description:
      "Perpetual funding for a symbol: the current rate, the next funding " +
      "time, the mean over the window, and how many consecutive settlements " +
      "have been positive or negative. Rates are percent per funding " +
      "interval — check intervalHours, it is 8h on Binance and OKX but 1h on " +
      "Hyperliquid, so the figures are not comparable across venues without it.",
    parameters: {
      type: "object",
      properties: {
        symbol: { type: "string", description: 'Bare ticker, e.g. "SOL".' },
        lookback_hours: {
          type: "integer",
          description: "Window for the mean and run lengths. Defaults to 24.",
        },
      },
      required: ["symbol"],
    },
  },

  async execute(args) {
    const ticker = symbol(args);
    const hours = integer(args, "lookback_hours", {
      min: 1,
      max: 720,
      fallback: 24,
    });

    const key = `${ticker}:funding:${hours}`;
    const result = await cached(key, TTL.funding, () =>
      router.funding(ticker, hours),
    );

    /* The snapshot carries its own fetchedAt; the cache envelope's is
       authoritative, so it goes last. On a hit both are the time of the
       original upstream call, which is exactly the staleness the prompt
       requires the agent to report. */
    return {
      ...result.value,
      fetchedAt: result.fetchedAt,
      servedFromCache: result.hit,
    };
  },
};

export const getOpenInterest: RegisteredTool = {
  def: {
    name: "get_open_interest",
    description:
      "Current open interest for a symbol and its change across the window. " +
      "changePct is null when the source exposes no history — say so rather " +
      "than describing a change you cannot see.",
    parameters: {
      type: "object",
      properties: {
        symbol: { type: "string", description: 'Bare ticker, e.g. "SOL".' },
        lookback_hours: {
          type: "integer",
          description: "Window for the change. Defaults to 24.",
        },
      },
      required: ["symbol"],
    },
  },

  async execute(args) {
    const ticker = symbol(args);
    const hours = integer(args, "lookback_hours", {
      min: 1,
      max: 720,
      fallback: 24,
    });

    const key = `${ticker}:oi:${hours}`;
    const result = await cached(key, TTL.openInterest, () =>
      router.openInterest(ticker, hours),
    );

    return {
      ...result.value,
      fetchedAt: result.fetchedAt,
      servedFromCache: result.hit,
    };
  },
};

export const MARKET_TOOLS = [
  getMarketSnapshot,
  getOhlcvSummary,
  getFundingRate,
  getOpenInterest,
];
