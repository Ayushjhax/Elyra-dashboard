import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* CoinGecko's client: the key picks the plan (host, header, the on-chain
   source), and a rate limit or a refusal rests CoinGecko so Pyth answers
   instead of the same refusal being asked for on every poll. Upstream is
   mocked; nothing here calls CoinGecko. */

vi.mock("@/lib/market/cache", () => ({
  cached: async (_key: string, _ttl: number, compute: () => Promise<unknown>) => ({ value: await compute(), fetchedAt: "2026-12-08T14:06:00.000Z", hit: false }),
}));

const MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const KEY = "test-key-not-a-real-credential";

let fetchMock: ReturnType<typeof vi.fn>;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const marketRow = { id: "bitcoin", symbol: "btc", name: "Bitcoin", current_price: 91_000, last_updated: "2026-12-08T14:05:00.000Z" };

async function load() {
  return import("@/lib/providers/coingecko");
}

function requested(index = 0): { url: string; headers: Record<string, string> } {
  const [url, init] = fetchMock.mock.calls[index] as [string, { headers: Record<string, string> }];
  return { url, headers: init.headers };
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
  vi.useRealTimers();
  delete process.env.COINGECKO_PRO_API_KEY;
  delete process.env.COINGECKO_API_KEY;
});

describe("plans", () => {
  it("sends a Pro key as Pro's header to Pro's host, never in the URL", async () => {
    process.env.COINGECKO_PRO_API_KEY = KEY;
    fetchMock.mockResolvedValue(json([marketRow]));
    const { coingeckoPlan, coingeckoQuotes } = await load();

    expect(coingeckoPlan()).toBe("pro");
    const { quotes } = await coingeckoQuotes(["bitcoin"]);
    expect(quotes.get("bitcoin")?.priceUsd).toBe(91_000);
    const { url, headers } = requested();
    expect(url.startsWith("https://pro-api.coingecko.com/api/v3/coins/markets?")).toBe(true);
    expect(url).not.toContain(KEY);
    expect(headers["x-cg-pro-api-key"]).toBe(KEY);
  });

  it("prefers the Pro key when both are set", async () => {
    process.env.COINGECKO_PRO_API_KEY = KEY;
    process.env.COINGECKO_API_KEY = "demo-key";
    const { coingeckoPlan } = await load();
    expect(coingeckoPlan()).toBe("pro");
  });

  it("sends a Demo key as Demo's header to the public host", async () => {
    process.env.COINGECKO_API_KEY = KEY;
    fetchMock.mockResolvedValue(json({ data: { attributes: { token_prices: { [MINT]: "0.42" } } } }));
    const { coingeckoPlan, coingeckoOnchainPrices } = await load();

    expect(coingeckoPlan()).toBe("demo");
    await coingeckoOnchainPrices("solana", [MINT]);
    const { url, headers } = requested();
    expect(url.startsWith("https://api.coingecko.com/api/v3/onchain/simple/networks/solana/token_price/")).toBe(true);
    expect(headers["x-cg-demo-api-key"]).toBe(KEY);
  });

  it("reads on-chain prices from GeckoTerminal's public API, and skips the aggregate, without a key", async () => {
    fetchMock.mockResolvedValue(json({ data: { attributes: { token_prices: { [MINT]: "0.42" } } } }));
    const { coingeckoPlan, coingeckoOnchainPrices, coingeckoTokenPrices } = await load();

    expect(coingeckoPlan()).toBe("keyless");
    expect((await coingeckoTokenPrices("solana", [MINT])).size).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();

    const quotes = await coingeckoOnchainPrices("solana", [MINT]);
    expect(quotes.get(MINT)).toMatchObject({ priceUsd: 0.42, basis: "onchain" });
    expect(requested().url.startsWith("https://api.geckoterminal.com/api/v2/simple/networks/solana/token_price/")).toBe(true);
  });

  it("asks only for coins in its id table, never by ticker", async () => {
    const { coingeckoQuotes } = await load();
    expect((await coingeckoQuotes(["not-a-mapped-coin"])).quotes.size).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("rests", () => {
  it("rests every CoinGecko read for a minute after a 429, then asks again by itself", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.parse("2026-12-08T14:00:00.000Z"));
    process.env.COINGECKO_API_KEY = KEY;
    fetchMock.mockResolvedValueOnce(json({ status: { error_code: 429 } }, 429));
    const { coingeckoQuotes, coingeckoOnchainPrices, CoinGeckoError } = await load();

    await expect(coingeckoQuotes(["bitcoin"])).rejects.toMatchObject({ kind: "rate_limit" });
    /* Every family rests: the limit is per key. */
    await expect(coingeckoQuotes(["bitcoin"])).rejects.toBeInstanceOf(CoinGeckoError);
    expect((await coingeckoOnchainPrices("solana", [MINT])).size).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.parse("2026-12-08T14:01:01.000Z"));
    fetchMock.mockResolvedValueOnce(json([marketRow]));
    expect((await coingeckoQuotes(["bitcoin"])).quotes.has("bitcoin")).toBe(true);
  });

  it("rests only the refused endpoint for fifteen minutes after a plan refusal", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.parse("2026-12-08T14:00:00.000Z"));
    process.env.COINGECKO_API_KEY = KEY;
    fetchMock.mockResolvedValueOnce(json({ status: { error_code: 10005, error_message: "Plan does not cover this endpoint" } }, 401));
    const { coingeckoTokenPrices, coingeckoQuotes } = await load();

    /* A token read that fails is an absent price, never a thrown page. */
    expect((await coingeckoTokenPrices("solana", [MINT])).size).toBe(0);
    expect((await coingeckoTokenPrices("solana", [MINT])).size).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce(json([marketRow]));
    expect((await coingeckoQuotes(["bitcoin"])).quotes.has("bitcoin")).toBe(true);

    vi.setSystemTime(Date.parse("2026-12-08T14:14:00.000Z"));
    expect((await coingeckoTokenPrices("solana", [MINT])).size).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    vi.setSystemTime(Date.parse("2026-12-08T14:15:01.000Z"));
    fetchMock.mockResolvedValueOnce(json({ [MINT]: { usd: 0.42, last_updated_at: 1_796_738_700 } }));
    expect((await coingeckoTokenPrices("solana", [MINT])).get(MINT)?.priceUsd).toBe(0.42);
  });

  it("reports an outage as an upstream failure, without resting", async () => {
    process.env.COINGECKO_API_KEY = KEY;
    fetchMock.mockResolvedValueOnce(json({}, 503)).mockResolvedValueOnce(json([marketRow]));
    const { coingeckoQuotes } = await load();

    await expect(coingeckoQuotes(["bitcoin"])).rejects.toMatchObject({ kind: "upstream", status: 503 });
    expect((await coingeckoQuotes(["bitcoin"])).quotes.has("bitcoin")).toBe(true);
  });
});
