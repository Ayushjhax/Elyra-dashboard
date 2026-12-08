import { describe, expect, it } from "vitest";
import { parseLiquidityEvents, parseMarketQuotes, parseOnchainTokenPrices, parseTokenPools, parseTokenPrices } from "@/lib/market/coingecko/parse";

const FETCHED = "2026-12-08T14:06:00.000Z";
const MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

describe("parseMarketQuotes", () => {
  const row = {
    id: "solana",
    symbol: "sol",
    name: "Solana",
    current_price: 140.12,
    price_change_percentage_24h: -1.5,
    high_24h: 145,
    low_24h: 138,
    total_volume: 3.1e9,
    market_cap: 7.2e10,
    fully_diluted_valuation: 8.4e10,
    circulating_supply: 5.1e8,
    total_supply: 6e8,
    max_supply: null,
    last_updated: "2026-12-08T14:05:12.345Z",
  };

  it("reads every field, upper-cases the symbol and keeps CoinGecko's own update time", () => {
    expect(parseMarketQuotes([row])).toEqual([
      {
        id: "solana",
        symbol: "SOL",
        name: "Solana",
        priceUsd: 140.12,
        change24hPct: -1.5,
        high24h: 145,
        low24h: 138,
        volume24hUsd: 3.1e9,
        marketCapUsd: 7.2e10,
        fdvUsd: 8.4e10,
        circulatingSupply: 5.1e8,
        totalSupply: 6e8,
        maxSupply: null,
        updatedAt: "2026-12-08T14:05:12.345Z",
      },
    ]);
  });

  it("drops a row with no usable price or time rather than reading it as zero", () => {
    expect(parseMarketQuotes([{ ...row, current_price: null }])).toEqual([]);
    expect(parseMarketQuotes([{ ...row, current_price: 0 }])).toEqual([]);
    expect(parseMarketQuotes([{ ...row, last_updated: "yesterday-ish" }])).toEqual([]);
    expect(parseMarketQuotes({ error: "rate limited" })).toEqual([]);
  });

  it("reads a missing optional figure as null, never zero", () => {
    const [quote] = parseMarketQuotes([{ ...row, fully_diluted_valuation: null, market_cap: 0 }]);
    expect(quote.fdvUsd).toBeNull();
    expect(quote.marketCapUsd).toBeNull();
  });
});

describe("parseTokenPrices", () => {
  it("prices a mint as asked, with CoinGecko's own timestamp", () => {
    const quotes = parseTokenPrices(
      { [MINT]: { usd: 0.42, usd_24h_change: 3.2, last_updated_at: 1_796_738_700 } },
      [MINT],
      FETCHED,
    );
    expect(quotes.get(MINT)).toEqual({
      address: MINT,
      priceUsd: 0.42,
      change24hPct: 3.2,
      observedAt: new Date(1_796_738_700 * 1000).toISOString(),
      observedBy: "provider",
      basis: "aggregate",
    });
  });

  it("falls back to the fetch time, and says so, when CoinGecko gives none", () => {
    const quote = parseTokenPrices({ [MINT]: { usd: 0.42 } }, [MINT], FETCHED).get(MINT);
    expect(quote).toMatchObject({ observedAt: FETCHED, observedBy: "fetch", change24hPct: null });
  });

  it("matches an EVM address case-insensitively, and only addresses that were asked", () => {
    const evm = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
    const quotes = parseTokenPrices({ [evm.toLowerCase()]: { usd: 1 }, "0xother": { usd: 5 } }, [evm], FETCHED);
    expect([...quotes.keys()]).toEqual([evm]);
  });

  it("leaves out a mint without a positive price", () => {
    expect(parseTokenPrices({ [MINT]: { usd: 0 } }, [MINT], FETCHED).size).toBe(0);
    expect(parseTokenPrices({}, [MINT], FETCHED).size).toBe(0);
  });
});

describe("parseOnchainTokenPrices", () => {
  it("reads the string prices GeckoTerminal sends, with the pool's last trade as the time", () => {
    const quotes = parseOnchainTokenPrices(
      {
        data: {
          attributes: {
            token_prices: { [MINT]: "0.4187" },
            h24_price_change_percentage: { [MINT]: "-2.1" },
            last_trade_timestamp: { [MINT]: 1_796_738_710 },
          },
        },
      },
      [MINT],
      FETCHED,
    );
    expect(quotes.get(MINT)).toEqual({
      address: MINT,
      priceUsd: 0.4187,
      change24hPct: -2.1,
      observedAt: new Date(1_796_738_710 * 1000).toISOString(),
      observedBy: "provider",
      basis: "onchain",
    });
  });

  it("uses the fetch time when the trade timestamp is missing", () => {
    const quote = parseOnchainTokenPrices({ data: { attributes: { token_prices: { [MINT]: "0.4" } } } }, [MINT], FETCHED).get(MINT);
    expect(quote).toMatchObject({ observedAt: FETCHED, observedBy: "fetch", change24hPct: null });
  });

  it("drops a null or unparseable price", () => {
    const body = { data: { attributes: { token_prices: { [MINT]: null, other: "abc" } } } };
    expect(parseOnchainTokenPrices(body, [MINT, "other"], FETCHED).size).toBe(0);
    expect(parseOnchainTokenPrices(null, [MINT], FETCHED).size).toBe(0);
  });
});

describe("parseTokenPools", () => {
  it("keeps the last hour's activity beside the day's, and a pool's DEX by GeckoTerminal's id", () => {
    const [pool] = parseTokenPools(
      {
        data: [
          {
            id: "solana_POOL1",
            attributes: {
              address: "POOL1",
              name: "GOAT / SOL",
              reserve_in_usd: "812345.12",
              volume_usd: { h1: "1200.5", h24: "40000" },
              transactions: { h1: { buys: 3, sells: 4, buyers: 2, sellers: 4 }, h24: { buys: 90, sells: 70, buyers: 50, sellers: 40 } },
              price_change_percentage: { h24: "-2" },
              pool_created_at: "2024-10-01T00:00:00Z",
            },
            relationships: { dex: { data: { id: "pumpswap" } }, base_token: { data: { id: "solana_MINT" } }, quote_token: { data: { id: "solana_So11111111111111111111111111111111111111112" } } },
          },
        ],
        included: [{ id: "pumpswap", type: "dex", attributes: { name: "PumpSwap" } }],
      },
      "solana",
    );
    expect(pool).toMatchObject({
      dexId: "pumpswap",
      dexName: "PumpSwap",
      reserveUsd: "812345.12",
      volume1hUsd: "1200.5",
      transactions1h: { buys: 3, sells: 4, buyers: 2, sellers: 4 },
      transactions24h: { buys: 90, sells: 70 },
    });
  });
});

describe("parseLiquidityEvents", () => {
  /* CoinGecko's own example (docs: Liquidity Events by Pool Address). */
  const SIG = "ya1EoX4PYj6vh3h5iVnqpXrs1K4tB2u1xsYadxU27kbKzGgfNihLgek1qSU68ws3o4VYsngpGFw4HNGqfbKaoVv";
  const example = {
    id: `solana_457611113_${SIG}_20_1792148006`,
    type: "liquidity_event",
    attributes: {
      block_number: 457611113,
      tx_hash: SIG,
      tx_from_address: "8wUyLahcTw85GWGxsXWNgPF7DEbMPH45zpkjJnxPYrNP",
      block_timestamp: "2026-10-16T10:53:26Z",
      kind: "remove",
      base_token_address: "3GP5xgK7cdSeWkgmcAh4vomARuDYoWi89saU3AKZnhKm",
      base_token_amount: "131587980.65415",
      quote_token_address: "So11111111111111111111111111111111111111112",
      quote_token_amount: "187.258906",
      base_token_price_in_usd: "0.0001417",
      quote_token_price_in_usd: "106.496866",
      volume_in_usd: "38593.231589",
    },
  };

  it("reads an event exactly as recorded, amounts untouched, with its transaction and time", () => {
    const { events, nextCursor } = parseLiquidityEvents({ data: [example], meta: { next_cursor: null } }, "solana");
    expect(nextCursor).toBeNull();
    expect(events).toEqual([
      {
        id: example.id,
        kind: "remove",
        at: "2026-10-16T10:53:26.000Z",
        blockNumber: 457611113,
        txHash: SIG,
        fromAddress: "8wUyLahcTw85GWGxsXWNgPF7DEbMPH45zpkjJnxPYrNP",
        baseTokenAddress: "3GP5xgK7cdSeWkgmcAh4vomARuDYoWi89saU3AKZnhKm",
        baseTokenAmount: "131587980.65415",
        quoteTokenAddress: "So11111111111111111111111111111111111111112",
        quoteTokenAmount: "187.258906",
        baseTokenPriceUsd: "0.0001417",
        quoteTokenPriceUsd: "106.496866",
        volumeUsd: "38593.231589",
      },
    ]);
  });

  it("drops an event it cannot identify or whose direction or amounts are unclear, and keeps the cursor", () => {
    const broken = (patch: Record<string, unknown>) => ({ ...example, attributes: { ...example.attributes, ...patch } });
    const { events, nextCursor } = parseLiquidityEvents(
      {
        data: [
          broken({ tx_hash: "not-a-signature" }),
          broken({ kind: "swap" }),
          broken({ base_token_amount: "-5" }),
          broken({ block_timestamp: "yesterday" }),
          broken({ quote_token_amount: null }),
          { ...example, attributes: { ...example.attributes, kind: "add" } },
        ],
        meta: { next_cursor: "abc" },
      },
      "solana",
    );
    expect(events.map((event) => event.kind)).toEqual(["add"]);
    expect(nextCursor).toBe("abc");
    expect(parseLiquidityEvents(null, "solana")).toEqual({ events: [], nextCursor: null });
  });
});
