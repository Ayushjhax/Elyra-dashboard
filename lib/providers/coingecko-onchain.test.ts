import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseOnchainTokenData, parseTokenPools } from "@/lib/market/coingecko/parse";

/* CoinGecko's on-chain token data and pools, for Exit Watch's benchmark:
   every plan's host and header, what the parsers keep, and what they drop.
   Upstream is mocked; nothing here calls CoinGecko. */

vi.mock("@/lib/market/cache", () => ({
  cached: async (_key: string, _ttl: number, compute: () => Promise<unknown>) => ({ value: await compute(), fetchedAt: FETCHED, hit: false }),
}));

const FETCHED = "2026-12-08T12:00:30.000Z";
const WIF = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const KEY = "test-key-not-a-real-credential";

/** `/onchain/simple/networks/solana/token_price/…` with every include, as the Pro plan answers. */
const TOKEN_DATA = {
  data: {
    id: "a1b2",
    type: "simple_token_price",
    attributes: {
      token_prices: { [WIF]: "0.4031250000", [USDC]: "0.9998" },
      market_cap_usd: { [WIF]: null, [USDC]: null },
      h24_volume_usd: { [WIF]: "12345678.9", [USDC]: "987654321" },
      h24_price_change_percentage: { [WIF]: "-3.25", [USDC]: "0.01" },
      total_reserve_in_usd: { [WIF]: "8123456.78", [USDC]: "456789012.3" },
      last_trade_timestamp: { [WIF]: 1_796_731_200, [USDC]: 1_796_731_210 },
    },
  },
};

const POOLS = {
  data: [
    {
      id: "solana_EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx",
      type: "pool",
      attributes: {
        address: "EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx",
        name: "WIF / SOL",
        reserve_in_usd: "5123456.7",
        pool_created_at: "2024-01-03T10:11:12Z",
        volume_usd: { h24: "4567890.1" },
        price_change_percentage: { h24: "-2.1" },
        transactions: { h24: { buys: 1200, sells: 1350, buyers: 640, sellers: 700 } },
      },
      relationships: {
        base_token: { data: { id: `solana_${WIF}`, type: "token" } },
        quote_token: { data: { id: "solana_So11111111111111111111111111111111111111112", type: "token" } },
        dex: { data: { id: "raydium", type: "dex" } },
      },
    },
    {
      id: "solana_7Q2afV64in6N6SeZsAAB81TJzwDoD6zpqmHkzi9Dcavn",
      type: "pool",
      attributes: { name: "WIF / USDC", reserve_in_usd: "not a number", transactions: { h24: { buys: 3 } } },
      relationships: { dex: { data: { id: "meteora", type: "dex" } } },
    },
    { id: 12, attributes: { address: "x" } },
    { id: "ethereum_0xabc", attributes: {} },
  ],
  included: [
    { id: "raydium", type: "dex", attributes: { name: "Raydium" } },
    { id: "meteora", type: "dex", attributes: { name: "Meteora" } },
  ],
};

describe("parseOnchainTokenData", () => {
  it("keeps each price as CoinGecko's string, with reserves, volume, change and the last trade's time", () => {
    const tokens = parseOnchainTokenData(TOKEN_DATA, [WIF, USDC], FETCHED);
    expect(tokens.get(WIF)).toEqual({
      address: WIF,
      priceUsd: "0.4031250000",
      reserveUsd: "8123456.78",
      volume24hUsd: "12345678.9",
      change24hPct: "-3.25",
      observedAt: "2026-12-08T12:00:00.000Z",
      observedBy: "provider",
    });
    expect(tokens.get(USDC)?.priceUsd).toBe("0.9998");
  });

  it("falls back to the fetch time, and says so, when no trade time is given (the keyless answer)", () => {
    const keyless = { data: { attributes: { token_prices: { [WIF]: "0.40" } } } };
    expect(parseOnchainTokenData(keyless, [WIF], FETCHED).get(WIF)).toMatchObject({ observedAt: FETCHED, observedBy: "fetch", reserveUsd: null, volume24hUsd: null });
  });

  it("matches an address whatever its case, and drops a zero, missing or unreadable price", () => {
    const body = { data: { attributes: { token_prices: { [WIF.toLowerCase()]: "0.4", [USDC]: "0", other: "abc" } } } };
    const tokens = parseOnchainTokenData(body, [WIF, USDC, "other", "absent"], FETCHED);
    expect(tokens.get(WIF)?.priceUsd).toBe("0.4");
    expect(tokens.has(USDC)).toBe(false);
    expect(tokens.has("other")).toBe(false);
    expect(tokens.has("absent")).toBe(false);
    expect(parseOnchainTokenData(null, [WIF], FETCHED).size).toBe(0);
  });
});

describe("parseTokenPools", () => {
  it("keeps the pool's id, address, dex, tokens, figures and creation time, in CoinGecko's order", () => {
    const pools = parseTokenPools(POOLS, "solana");
    expect(pools).toHaveLength(2);
    expect(pools[0]).toEqual({
      id: "solana_EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx",
      address: "EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx",
      name: "WIF / SOL",
      dexId: "raydium",
      dexName: "Raydium",
      baseTokenAddress: WIF,
      quoteTokenAddress: "So11111111111111111111111111111111111111112",
      reserveUsd: "5123456.7",
      volume24hUsd: "4567890.1",
      transactions24h: { buys: 1200, sells: 1350, buyers: 640, sellers: 700 },
      /* This body carries only the day's window; the hour's is null, never zero. */
      transactions1h: null,
      volume1hUsd: null,
      priceChange24hPct: "-2.1",
      createdAt: "2024-01-03T10:11:12.000Z",
    });
  });

  it("takes the address from the id when the attributes lack it, and leaves unreadable figures null", () => {
    const second = parseTokenPools(POOLS, "solana")[1];
    expect(second).toMatchObject({
      address: "7Q2afV64in6N6SeZsAAB81TJzwDoD6zpqmHkzi9Dcavn",
      dexName: "Meteora",
      reserveUsd: null,
      transactions24h: null,
      baseTokenAddress: null,
    });
  });

  it("reads nothing from a body that is not a pool list", () => {
    expect(parseTokenPools({ data: {} }, "solana")).toEqual([]);
    expect(parseTokenPools(null, "solana")).toEqual([]);
  });
});

/* ------------------------------------------------------------------------- */

let fetchMock: ReturnType<typeof vi.fn>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function requested(index = 0): { url: URL; headers: Record<string, string> } {
  const [url, init] = fetchMock.mock.calls[index] as [string, { headers: Record<string, string> }];
  return { url: new URL(url), headers: init.headers };
}

beforeEach(() => {
  vi.resetModules();
  delete process.env.COINGECKO_PRO_API_KEY;
  delete process.env.COINGECKO_API_KEY;
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.COINGECKO_PRO_API_KEY;
  delete process.env.COINGECKO_API_KEY;
});

describe("coingeckoOnchainTokenData", () => {
  it("asks Pro's on-chain host for the token and USDC in one request, the key in a header", async () => {
    process.env.COINGECKO_PRO_API_KEY = KEY;
    fetchMock.mockResolvedValue(json(TOKEN_DATA));
    const { coingeckoOnchainTokenData, coingeckoOnchainSource } = await import("@/lib/providers/coingecko");
    const { tokens, fetchedAt } = await coingeckoOnchainTokenData("solana", [WIF, USDC, WIF]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const { url, headers } = requested();
    expect(url.origin).toBe("https://pro-api.coingecko.com");
    expect(url.pathname).toBe(`/api/v3/onchain/simple/networks/solana/token_price/${[USDC, WIF].sort().join(",")}`);
    expect(url.searchParams.get("include_total_reserve_in_usd")).toBe("true");
    expect(url.searchParams.get("include_24hr_vol")).toBe("true");
    expect(url.searchParams.get("include_24hr_price_change")).toBe("true");
    /* The flag that makes CoinGecko send each price's last trade time. */
    expect(url.searchParams.get("include_inactive_source")).toBe("true");
    expect(url.toString()).not.toContain(KEY);
    expect(headers["x-cg-pro-api-key"]).toBe(KEY);
    expect(tokens.size).toBe(2);
    expect(fetchedAt).toBe(FETCHED);
    expect(coingeckoOnchainSource()).toMatchObject({ plan: "pro", name: "CoinGecko API", url: "https://www.coingecko.com/en/api" });
  });

  it("asks GeckoTerminal's public API without a key, and attributes it", async () => {
    fetchMock.mockResolvedValue(json(TOKEN_DATA));
    const { coingeckoOnchainTokenData, coingeckoOnchainSource } = await import("@/lib/providers/coingecko");
    await coingeckoOnchainTokenData("solana", [WIF]);
    const { url, headers } = requested();
    expect(url.origin).toBe("https://api.geckoterminal.com");
    expect(url.pathname).toBe(`/api/v2/simple/networks/solana/token_price/${WIF}`);
    expect(headers["x-cg-pro-api-key"]).toBeUndefined();
    expect(headers["x-cg-demo-api-key"]).toBeUndefined();
    expect(coingeckoOnchainSource()).toMatchObject({ plan: "keyless", name: "GeckoTerminal", url: "https://www.geckoterminal.com" });
  });

  it("throws a rate limit as such, so the check can tell an outage from a missing price", async () => {
    process.env.COINGECKO_PRO_API_KEY = KEY;
    fetchMock.mockResolvedValue(json({ status: { error_code: 429 } }, 429));
    const { coingeckoOnchainTokenData } = await import("@/lib/providers/coingecko");
    await expect(coingeckoOnchainTokenData("solana", [WIF])).rejects.toMatchObject({ name: "CoinGeckoError", kind: "rate_limit" });
  });
});

describe("coingeckoTokenPools", () => {
  it("asks for the token's pools with their dexes and keeps CoinGecko's ranking", async () => {
    process.env.COINGECKO_PRO_API_KEY = KEY;
    fetchMock.mockResolvedValue(json(POOLS));
    const { coingeckoTokenPools } = await import("@/lib/providers/coingecko");
    const { pools, fetchedAt } = await coingeckoTokenPools("solana", WIF);
    const { url } = requested();
    expect(url.pathname).toBe(`/api/v3/onchain/networks/solana/tokens/${WIF}/pools`);
    expect(url.searchParams.get("include")).toBe("dex");
    expect(pools.map((pool) => pool.dexName)).toEqual(["Raydium", "Meteora"]);
    expect(fetchedAt).toBe(FETCHED);
  });

  it("throws when CoinGecko refuses the plan", async () => {
    process.env.COINGECKO_PRO_API_KEY = KEY;
    fetchMock.mockResolvedValue(json({ error_code: 10005 }, 401));
    const { coingeckoTokenPools } = await import("@/lib/providers/coingecko");
    await expect(coingeckoTokenPools("solana", WIF)).rejects.toMatchObject({ kind: "refused" });
  });
});

describe("coingeckoAggregateTokenData", () => {
  const AGGREGATE = {
    [WIF.toLowerCase()]: { usd: 0.1239495887, usd_24h_change: -2.21, last_updated_at: 1_796_731_190 },
    [USDC.toLowerCase()]: { usd: 0.9998283336336321, last_updated_at: 1_796_731_195 },
  };

  it("asks for both addresses in one request on a keyed plan, with CoinGecko's own update times", async () => {
    process.env.COINGECKO_PRO_API_KEY = KEY;
    fetchMock.mockResolvedValue(json(AGGREGATE));
    const { coingeckoAggregateTokenData } = await import("@/lib/providers/coingecko");
    const { tokens, fetchedAt } = await coingeckoAggregateTokenData("solana", [WIF, USDC]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const { url, headers } = requested();
    expect(url.origin + url.pathname).toBe("https://pro-api.coingecko.com/api/v3/simple/token_price/solana");
    expect(url.searchParams.get("contract_addresses")).toBe([USDC, WIF].sort().join(","));
    expect(url.searchParams.get("include_last_updated_at")).toBe("true");
    expect(url.searchParams.get("precision")).toBe("full");
    expect(headers["x-cg-pro-api-key"]).toBe(KEY);
    expect(tokens.get(USDC)).toMatchObject({ priceUsd: 0.9998283336336321, observedAt: "2026-12-08T11:59:55.000Z", observedBy: "provider", basis: "aggregate" });
    expect(tokens.get(WIF)?.change24hPct).toBe(-2.21);
    expect(fetchedAt).toBe(FETCHED);
  });

  it("asks one address per request without a key, the most that plan allows", async () => {
    fetchMock.mockImplementation(async () => json(AGGREGATE));
    const { coingeckoAggregateTokenData } = await import("@/lib/providers/coingecko");
    const { tokens } = await coingeckoAggregateTokenData("solana", [WIF, USDC]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(requested(0).url.origin).toBe("https://api.coingecko.com");
    expect(requested(0).url.searchParams.get("contract_addresses")?.split(",")).toHaveLength(1);
    expect(tokens.size).toBe(2);
  });

  it("throws when the read fails, where the price-of-record reader would go quiet", async () => {
    process.env.COINGECKO_PRO_API_KEY = KEY;
    fetchMock.mockResolvedValue(json({ status: { error_code: 429 } }, 429));
    const { coingeckoAggregateTokenData } = await import("@/lib/providers/coingecko");
    await expect(coingeckoAggregateTokenData("solana", [WIF, USDC])).rejects.toMatchObject({ kind: "rate_limit" });
  });
});
