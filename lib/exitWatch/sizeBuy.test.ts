import { describe, expect, it } from "vitest";
import { parseDec, type Dec } from "@/lib/exitWatch/decimal";
import { USDC_MINT, WSOL_MINT, type CheckDeps } from "@/lib/exitWatch/check";
import { sampleById } from "@/lib/exitWatch/samples";
import { resolveBuyToken, runRoundTrip, type BuyToken } from "@/lib/exitWatch/sizeBuy";
import type { TokenQuote } from "@/lib/market/coingecko/parse";
import { CoinGeckoError } from "@/lib/providers/coingecko";
import type { IndicativeQuote, IndicativeQuoteRequest } from "@/lib/providers/jupiter";
import { fail, ok, type ToolResult } from "@/lib/providers/types";

/* Size a buy end to end, every source injected: the sale asked for exactly
   what the purchase returned, rows that fail on their own, at most two
   quotes in flight, and a gap that stands without CoinGecko. Nothing here
   reaches a network. */

const NOW = Date.parse("2026-12-08T12:00:00.000Z");
const MINT = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const d = (text: string): Dec => parseDec(text) as Dec;

const TOKEN: BuyToken = { mint: MINT, native: false, symbol: "WIF", name: "dogwifhat", verified: true, decimals: 6, sampleId: null, illustrative: false };
const INPUTS = [BigInt(100_000_000), BigInt(1_000_000_000), BigInt(10_000_000_000)];

function quote(request: IndicativeQuoteRequest, outAmount: string): ToolResult<IndicativeQuote> {
  return ok<IndicativeQuote>(
    {
      inputMint: request.inputMint,
      outputMint: request.outputMint,
      inAmount: request.amount,
      outAmount,
      minOutAmount: null,
      priceImpactPct: "0.1",
      feeBps: 5,
      feeMint: USDC_MINT,
      router: "iris",
      routeLabels: ["Raydium"],
      requestId: `req-${request.inputMint === USDC_MINT ? "buy" : "sell"}-${request.amount}`,
      networkFees: null,
      quotedAt: "2026-12-08T12:00:00.000Z",
    },
    "jupiter",
  );
}

function listed(address: string, priceUsd: number): TokenQuote {
  return { address, priceUsd, change24hPct: null, observedAt: "2026-12-08T11:59:30.000Z", observedBy: "provider", basis: "aggregate" };
}

/**
 * A market where a buy gets 8.111498557 tokens per USDC, odd to the last
 * unit, and a sale returns what `sell` says for each exact token amount.
 */
function deps(over: { quote?: CheckDeps["quote"]; aggregate?: CheckDeps["aggregate"] } = {}): CheckDeps & { asked: IndicativeQuoteRequest[]; peak: () => number } {
  const asked: IndicativeQuoteRequest[] = [];
  let inFlight = 0;
  let peak = 0;
  const market: CheckDeps["quote"] = async (request) => {
    if (request.inputMint === USDC_MINT) return quote(request, ((BigInt(request.amount) * BigInt(8_111_498_557)) / BigInt(1_000_000_000)).toString());
    /* Selling back: 99.5% of the USDC the tokens cost, rounded down to the base unit. */
    return quote(request, ((BigInt(request.amount) * BigInt(1_000_000_000) * BigInt(995)) / (BigInt(8_111_498_557) * BigInt(1000))).toString());
  };
  const answer = over.quote ?? market;
  return {
    asked,
    peak: () => peak,
    aggregate: over.aggregate ?? (async (_platform, addresses) => ({ tokens: new Map(addresses.map((address) => [address, listed(address, address === USDC_MINT ? 1 : 0.12)])), fetchedAt: "2026-12-08T12:00:00.000Z" })),
    tokenData: async () => ({ tokens: new Map(), fetchedAt: "2026-12-08T12:00:00.000Z" }),
    pools: async () => ({ pools: [], fetchedAt: "2026-12-08T12:00:00.000Z" }),
    liquidityEvents: async () => ({ events: [], more: false, fetchedAt: "2026-12-08T12:00:00.000Z" }),
    quote: async (request) => {
      asked.push(request);
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      try {
        return await answer(request);
      } finally {
        inFlight -= 1;
      }
    },
    source: () => ({ plan: "pro", name: "CoinGecko on-chain (GeckoTerminal)", url: "https://www.geckoterminal.com", detail: "test" }) as ReturnType<CheckDeps["source"]>,
    now: () => NOW,
  };
}

describe("runRoundTrip", () => {
  it("sells exactly the base units each purchase returned", async () => {
    const sources = deps();
    const estimate = await runRoundTrip(TOKEN, INPUTS, d("100"), 6, sources);

    for (const row of estimate.rows) {
      const buy = sources.asked.find((request) => request.inputMint === USDC_MINT && request.amount === row.input.amount);
      expect(buy).toEqual({ inputMint: USDC_MINT, outputMint: MINT, amount: row.input.amount });
      const sale = sources.asked.find((request) => request.inputMint === MINT && request.amount === row.tokens?.amount);
      expect(sale).toEqual({ inputMint: MINT, outputMint: USDC_MINT, amount: row.tokens?.amount });
      expect(row.buy.quote?.outAmount).toBe(row.sell.inAmount);
      expect(row.sell.quote?.requestId).toBe(`req-sell-${row.tokens?.amount}`);
    }
    expect(estimate.rows.map((row) => row.tokens?.amount)).toEqual(["811149855", "8111498557", "81114985570"]);
    expect(estimate.rows[0]?.proceeds?.amount).toBe("99499999");
    expect(estimate.rows[0]?.gap).toMatchObject({ amount: "500001", bps: "50.0001" });
    expect(sources.asked).toHaveLength(6);
    expect(estimate).toMatchObject({ kind: "round_trip", estimate: "indicative", legs: 2, status: "complete", networkFeesIncluded: false });
    expect(estimate.tolerance.bps).toBe("100");
    expect(estimate.sources.quotes.provider).toBe("jupiter");
  });

  it("keeps at most two quotes in flight, and each row's sale after its purchase", async () => {
    const sources = deps();
    await runRoundTrip(TOKEN, INPUTS, d("100"), 6, sources);
    expect(sources.peak()).toBeLessThanOrEqual(2);
    for (const amount of INPUTS) {
      const buyAt = sources.asked.findIndex((request) => request.inputMint === USDC_MINT && request.amount === amount.toString());
      const sellAt = sources.asked.findIndex((request) => request.inputMint === MINT && BigInt(request.amount) === (amount * BigInt(8_111_498_557)) / BigInt(1_000_000_000));
      expect(buyAt).toBeGreaterThanOrEqual(0);
      expect(sellAt).toBeGreaterThan(buyAt);
    }
  });

  it("lets one row fail without blanking the others", async () => {
    const base = deps();
    const sources = deps({
      quote: async (request) => {
        /* The middle purchase is rate-limited; the largest sale has no route. */
        if (request.inputMint === USDC_MINT && request.amount === "1000000000") return fail<IndicativeQuote>("jupiter", "RATE_LIMIT", "Rate limited.");
        if (request.inputMint === MINT && request.amount === "81114985570") return fail<IndicativeQuote>("jupiter", "NOT_FOUND", "No route.");
        return (await base.quote(request)) as ToolResult<IndicativeQuote>;
      },
    });
    const estimate = await runRoundTrip(TOKEN, INPUTS, d("100"), 6, sources);
    const [small, middle, large] = estimate.rows;

    expect(small).toMatchObject({ status: "complete", withinTolerance: true });
    expect(small?.gap).not.toBeNull();
    expect(middle).toMatchObject({ status: "buy_failed", tokens: null, gap: null });
    expect(middle?.buy.status).toBe("rate_limited");
    expect(middle?.sell.status).toBe("not_asked");
    expect(large).toMatchObject({ status: "sell_failed", tokens: { amount: "81114985570" }, proceeds: null });
    expect(large?.sell.status).toBe("no_route");
    expect(estimate.status).toBe("partial");
    /* The failed purchase was never followed by a sale. */
    expect(sources.asked.filter((request) => request.inputMint === MINT)).toHaveLength(2);
  });

  it("keeps the gap when CoinGecko fails, and drops only the split", async () => {
    const rateLimit = async (): Promise<never> => {
      throw new CoinGeckoError("rate_limit", "limited", 429);
    };
    const sources = deps({ aggregate: rateLimit });
    sources.tokenData = rateLimit;
    const estimate = await runRoundTrip(TOKEN, INPUTS, d("100"), 6, sources);
    expect(estimate.reference.status).toBe("error");
    expect(estimate.status).toBe("complete");
    expect(estimate.rows.every((row) => row.gap !== null && row.split === null)).toBe(true);
  });

  it("splits each gap between the legs when CoinGecko answers", async () => {
    const estimate = await runRoundTrip(TOKEN, INPUTS, d("100"), 6, deps());
    expect(estimate.reference.status).toBe("fresh");
    const split = estimate.rows[1]?.split;
    expect(split).not.toBeNull();
    /* Exact decimals: the two parts add up to the round trip's dollar gap. */
    const sum = Number(split?.buyUsd) + Number(split?.sellUsd);
    expect(sum).toBeCloseTo(Number(split?.inputUsd) - Number(split?.proceedsUsd), 9);
  });
});

describe("resolveBuyToken", () => {
  const known = { decimals: async () => 6, describe: async () => ({ symbol: null, name: null, verified: false }) };

  it("resolves a symbol through Elyra's list, SOL as native", async () => {
    expect(await resolveBuyToken({ kind: "symbol", symbol: "SOL" }, known)).toMatchObject({ mint: WSOL_MINT, native: true, decimals: 9, symbol: "SOL" });
    expect(await resolveBuyToken({ kind: "symbol", symbol: "WIF" }, { ...known, describe: async () => ({ symbol: "WIF", name: "dogwifhat", verified: true }) })).toMatchObject({ mint: MINT, symbol: "WIF", verified: true });
    expect(await resolveBuyToken({ kind: "symbol", symbol: "NOTATOKEN" }, known)).toMatchObject({ code: "unknown_symbol" });
  });

  it("refuses USDC and names an unlisted mint by its address alone", async () => {
    expect(await resolveBuyToken({ kind: "mint", mint: USDC_MINT }, known)).toMatchObject({ code: "already_usdc" });
    expect(await resolveBuyToken({ kind: "symbol", symbol: "USDC" }, known)).toMatchObject({ code: "already_usdc" });
    expect(await resolveBuyToken({ kind: "mint", mint: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin" }, known)).toMatchObject({ verified: false, symbol: null, decimals: 6 });
  });

  it("marks a demo sample illustrative", async () => {
    const sample = sampleById("goat");
    if (sample === null) throw new Error("the goat sample is missing");
    expect(await resolveBuyToken({ kind: "sample", sample }, known)).toMatchObject({ sampleId: "goat", illustrative: true, symbol: "GOAT" });
  });
});
