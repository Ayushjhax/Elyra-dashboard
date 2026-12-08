import { describe, expect, it, vi, type Mock } from "vitest";
import { parseDec, type Dec } from "@/lib/exitWatch/decimal";
import { holdingPosition, mintDecimals, runExitCheck, runExitScan, samplePosition, USDC_MINT, WSOL_MINT, type CheckDeps, type ScanDeps } from "@/lib/exitWatch/check";
import type { ExitPosition } from "@/lib/exitWatch/types";
import { sampleById } from "@/lib/exitWatch/samples";
import type { OnchainPool, OnchainTokenData, TokenQuote } from "@/lib/market/coingecko/parse";
import { CoinGeckoError } from "@/lib/providers/coingecko";
import type { IndicativeQuote, IndicativeQuoteRequest } from "@/lib/providers/jupiter";
import { fail, ok, type ToolResult } from "@/lib/providers/types";
import type { Holding } from "@/lib/solana/holdings";

/* One exit check end to end, every source injected: what a check says when
   all goes well, when some of it fails, when nothing answers, and when there
   is no route. Nothing here reaches a network. */

const NOW = Date.parse("2026-12-08T12:00:00.000Z");
const MINT = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const OWNER = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const d = (text: string): Dec => parseDec(text) as Dec;

function token(address: string, priceUsd: string, observedAt = "2026-12-08T11:59:00.000Z"): OnchainTokenData {
  return { address, priceUsd, reserveUsd: "1000000", volume24hUsd: "500000", change24hPct: "-1.5", observedAt, observedBy: "provider" };
}

function listed(address: string, priceUsd: number, observedAt = "2026-12-08T11:59:30.000Z"): TokenQuote {
  return { address, priceUsd, change24hPct: -2.5, observedAt, observedBy: "provider", basis: "aggregate" };
}

const rateLimited = async (): Promise<never> => {
  throw new CoinGeckoError("rate_limit", "CoinGecko's rate limit was reached; Pyth answers for a minute.", 429);
};

const POOL: OnchainPool = {
  id: "solana_POOL1",
  address: "POOL1",
  name: "WIF / SOL",
  dexId: "raydium",
  dexName: "Raydium",
  baseTokenAddress: MINT,
  quoteTokenAddress: WSOL_MINT,
  reserveUsd: "800000",
  volume24hUsd: "400000",
  transactions24h: { buys: 10, sells: 12, buyers: 8, sellers: 9 },
  transactions1h: { buys: 1, sells: 2, buyers: 1, sellers: 2 },
  volume1hUsd: "12000",
  priceChange24hPct: "-1",
  createdAt: "2024-01-01T00:00:00.000Z",
};

function quoteFor(request: IndicativeQuoteRequest, outAmount: string): ToolResult<IndicativeQuote> {
  return ok<IndicativeQuote>(
    {
      inputMint: request.inputMint,
      outputMint: request.outputMint,
      inAmount: request.amount,
      outAmount,
      minOutAmount: null,
      priceImpactPct: "0.2",
      feeBps: 5,
      feeMint: USDC_MINT,
      router: "iris",
      routeLabels: ["Raydium"],
      requestId: `req-${request.amount}`,
      networkFees: null,
      quotedAt: "2026-12-08T12:00:00.000Z",
    },
    "jupiter",
  );
}

/** 1,000 tokens (6 decimals). Proceeds are given per amount; anything missing is no route. */
const POSITION: ExitPosition = {
  kind: "sample",
  sampleId: "wif",
  mint: MINT,
  native: false,
  symbol: "WIF",
  name: "dogwifhat",
  verified: true,
  decimals: 6,
  amount: "1000000000",
  amountDecimal: "1000",
  heldAmount: null,
  reservedAmount: null,
  illustrative: true,
  balanceReadAt: null,
};

function deps(over: Partial<Omit<CheckDeps, "quote">> & { outs?: Record<string, ToolResult<IndicativeQuote> | string> } = {}): CheckDeps & { quote: Mock<CheckDeps["quote"]> } {
  const outs = over.outs ?? { "100000000": "99800000", "250000000": "248750000", "500000000": "492500000", "750000000": "743250000", "1000000000": "970000000" };
  const quote = vi.fn<CheckDeps["quote"]>(async (request) => {
    const out = outs[request.amount];
    if (out === undefined) return fail<IndicativeQuote>("jupiter", "NOT_FOUND", "Jupiter found no route for this pair at this size.");
    return typeof out === "string" ? quoteFor(request, out) : out;
  });
  return {
    /* By default CoinGecko lists neither as a coin — a long-tail token — so the on-chain price decides. */
    aggregate: async () => ({ tokens: new Map(), fetchedAt: "2026-12-08T12:00:00.000Z" }),
    tokenData: async () => ({ tokens: new Map([[MINT, token(MINT, "1")], [USDC_MINT, token(USDC_MINT, "1")]]), fetchedAt: "2026-12-08T12:00:00.000Z" }),
    pools: async () => ({ pools: [POOL], fetchedAt: "2026-12-08T12:00:00.000Z" }),
    liquidityEvents: async () => ({ events: [], more: false, fetchedAt: "2026-12-08T12:00:00.000Z" }),
    source: () => ({ plan: "pro", name: "CoinGecko API", url: "https://www.coingecko.com/en/api", detail: "On-chain data powered by CoinGecko API (paid plan)" }),
    now: () => NOW,
    ...over,
    quote,
  };
}

describe("runExitCheck", () => {
  it("prices every size, picks the passing one and carries every source and time", async () => {
    const live = deps();
    const check = await runExitCheck(POSITION, d("100"), 6, live);

    expect(check).toMatchObject({ kind: "exit_check", estimate: "indicative", status: "complete", checkedAt: "2026-12-08T12:00:00.000Z" });
    expect(check.steps.map((step) => step.shortfallBps)).toEqual(["20", "50", "150", "90", "300"]);
    expect(check.passing).toEqual({ percents: [75], amount: "750000000", amountDecimal: "750", shortfallBps: "90" });
    expect(check.reference).toMatchObject({ status: "fresh", fetchedAt: "2026-12-08T12:00:00.000Z", url: `https://www.geckoterminal.com/solana/tokens/${MINT}` });
    expect(check.reference.token).toMatchObject({ priceUsd: "1", observedBy: "provider", stale: false, reserveUsd: "1000000" });
    expect(check.pools.pools[0]).toMatchObject({ id: "solana_POOL1", dex: { id: "raydium", name: "Raydium" }, url: "https://www.geckoterminal.com/solana/pools/POOL1" });
    expect(check.steps[0]?.quote).toMatchObject({ requestId: "req-100000000", routeLabels: ["Raydium"], feeBps: 5 });
    expect(check.sources.reference).toMatchObject({ provider: "coingecko", url: "https://www.coingecko.com/en/api" });
    expect(check.sources.quotes).toMatchObject({ provider: "jupiter", url: "https://jup.ag" });
    expect(check.sources.balance).toBeNull();
    expect(check.output).toEqual({ mint: USDC_MINT, symbol: "USDC", decimals: 6 });

    /* Every question is for the exact base units, into USDC, never into anything else. */
    expect(live.quote.mock.calls.map(([request]) => request)).toEqual(
      ["100000000", "250000000", "500000000", "750000000", "1000000000"].map((amount) => ({ inputMint: MINT, outputMint: USDC_MINT, amount })),
    );
  });

  it("asks two quotes at a time at most", async () => {
    let open = 0;
    let most = 0;
    const base = deps();
    const quote = vi.fn(async (request: IndicativeQuoteRequest) => {
      open += 1;
      most = Math.max(most, open);
      await new Promise((resolve) => setTimeout(resolve, 5));
      open -= 1;
      return quoteFor(request, "1");
    });
    await runExitCheck(POSITION, d("100"), 6, { ...base, quote });
    expect(quote).toHaveBeenCalledTimes(5);
    expect(most).toBe(2);
  });

  it("never asks Jupiter about a zero size, and asks once for shares that share an amount", async () => {
    const live = deps({ outs: { "1": "1000000", "2": "2000000", "3": "3000000" } });
    const check = await runExitCheck({ ...POSITION, decimals: 0, amount: "3", amountDecimal: "3" }, d("100"), 6, live);
    expect(live.quote).toHaveBeenCalledTimes(3);
    expect(check.steps.map((step) => [step.percents, step.status])).toEqual([
      [[10, 25], "zero_size"],
      [[50], "quoted"],
      [[75], "quoted"],
      [[100], "quoted"],
    ]);
  });

  it("is partial, and keeps the rest, when one size is rate-limited and the pools fail", async () => {
    const live = deps({
      outs: { "100000000": "99800000", "250000000": fail<IndicativeQuote>("jupiter", "RATE_LIMIT", "Rate limited."), "500000000": "499000000", "750000000": fail<IndicativeQuote>("jupiter", "UPSTREAM_TIMEOUT", "Timed out."), "1000000000": "990000000" },
      pools: async () => {
        throw new CoinGeckoError("upstream", "CoinGecko answered 502.", 502);
      },
    });
    const check = await runExitCheck(POSITION, d("100"), 6, live);
    expect(check.status).toBe("partial");
    expect(check.steps.map((step) => step.status)).toEqual(["quoted", "rate_limited", "quoted", "error", "quoted"]);
    expect(check.steps[3]?.error).toEqual({ code: "upstream_timeout", message: "Timed out." });
    expect(check.pools).toMatchObject({ status: "error", pools: [], error: { code: "upstream" } });
    expect(check.passing?.percents).toEqual([100]);
  });

  it("keeps the quotes and withholds the passing size when CoinGecko is rate-limited", async () => {
    const live = deps({ aggregate: rateLimited, tokenData: rateLimited });
    const check = await runExitCheck(POSITION, d("100"), 6, live);
    expect(check.status).toBe("partial");
    expect(check.reference.status).toBe("error");
    /* In Exit Watch's words: nothing stands in for the benchmark. */
    expect(check.reference.error?.code).toBe("rate_limit");
    expect(check.reference.error?.message).not.toMatch(/pyth/i);
    expect(check.steps.every((step) => step.status === "quoted" && step.quotedUsd === null && step.shortfallBps === null)).toBe(true);
    expect(check.passing).toBeNull();
    expect(check.passingGap).toBe("no_reference");
  });

  it("calls an old CoinGecko price stale, shows the figures and withholds the passing size", async () => {
    const live = deps({
      tokenData: async () => ({ tokens: new Map([[MINT, token(MINT, "1", "2026-12-08T11:40:00.000Z")], [USDC_MINT, token(USDC_MINT, "1")]]), fetchedAt: "2026-12-08T12:00:00.000Z" }),
    });
    const check = await runExitCheck(POSITION, d("100"), 6, live);
    expect(check.reference.status).toBe("stale");
    expect(check.reference.token?.stale).toBe(true);
    expect(check.steps[0]?.shortfallBps).toBe("20");
    expect(check.passing).toBeNull();
    expect(check.passingGap).toBe("stale_reference");
    expect(check.status).toBe("partial");
  });

  it("is missing, not an error, when CoinGecko answers without the token's price", async () => {
    const live = deps({ tokenData: async () => ({ tokens: new Map([[USDC_MINT, token(USDC_MINT, "1")]]), fetchedAt: "2026-12-08T12:00:00.000Z" }) });
    const check = await runExitCheck(POSITION, d("100"), 6, live);
    expect(check.reference).toMatchObject({ status: "missing", token: null, error: null });
    expect(check.steps[0]).toMatchObject({ referenceUsd: null, quotedUsd: "99.8", shortfallBps: null });
  });

  it("is unavailable when nothing answers at all", async () => {
    const down = fail<IndicativeQuote>("jupiter", "UPSTREAM_UNAVAILABLE", "Jupiter is down.");
    const live = deps({
      outs: Object.fromEntries(["100000000", "250000000", "500000000", "750000000", "1000000000"].map((amount) => [amount, down])),
      aggregate: async () => {
        throw new Error("socket hang up");
      },
      tokenData: async () => {
        throw new Error("socket hang up");
      },
      pools: async () => {
        throw new Error("socket hang up");
      },
    });
    const check = await runExitCheck(POSITION, d("100"), 6, live);
    expect(check.status).toBe("unavailable");
    expect(check.reference.error).toEqual({ code: "upstream", message: "CoinGecko could not be reached." });
    expect(check.steps.every((step) => step.status === "error")).toBe(true);
  });

  it("reports no route at every size as a complete answer with nothing passing", async () => {
    const live = deps({ outs: {} });
    const check = await runExitCheck(POSITION, d("100"), 6, live);
    expect(check.status).toBe("complete");
    expect(check.steps.every((step) => step.status === "no_route")).toBe(true);
    expect(check.passing).toBeNull();
    expect(check.passingGap).toBe("none_quoted");
  });

  it("calls the smaller sizes Jupiter's floor when only the larger ones route", async () => {
    const live = deps({ outs: { "750000000": "748000000", "1000000000": "995000000" } });
    const check = await runExitCheck(POSITION, d("100"), 6, live);
    expect(check.steps.map((step) => step.status)).toEqual(["below_minimum", "below_minimum", "below_minimum", "quoted", "quoted"]);
    expect(check.passing?.percents).toEqual([100]);
  });
});

describe("the benchmark: aggregate first, on-chain after", () => {
  /* The case seen live on 2026-12-08: GeckoTerminal priced USDC 21 bps under
     its peg from junk pools, while CoinGecko's aggregate had it at 0.9998. */
  const onchainOff = async () => ({
    tokens: new Map([[MINT, token(MINT, "1.01")], [USDC_MINT, token(USDC_MINT, "0.9977")]]),
    fetchedAt: "2026-12-08T12:00:00.000Z",
  });

  it("values the token and the USDC at CoinGecko's aggregate while it is fresh, and keeps every read", async () => {
    const live = deps({
      aggregate: async () => ({ tokens: new Map([[MINT, listed(MINT, 1)], [USDC_MINT, listed(USDC_MINT, 0.9998)]]), fetchedAt: "2026-12-08T12:00:00.000Z" }),
      tokenData: onchainOff,
    });
    const check = await runExitCheck(POSITION, d("100"), 6, live);
    expect(check.reference.status).toBe("fresh");
    expect(check.reference.token).toMatchObject({ basis: "aggregate", priceUsd: "1", reserveUsd: null, change24hPct: "-2.5" });
    expect(check.reference.usdc).toMatchObject({ basis: "aggregate", priceUsd: "0.9998" });
    expect(check.reference.reads.map((read) => `${read.basis}:${read.mint === MINT ? "token" : "usdc"}`).sort()).toEqual(["aggregate:token", "aggregate:usdc", "onchain:token", "onchain:usdc"]);
    /* 100 tokens at $1 against 99.8 USDC at $0.9998: 99.78004, a 21.996 bps shortfall. */
    expect(check.steps[0]).toMatchObject({ referenceUsd: "100", quotedUsd: "99.78004", shortfallBps: "21.996" });
    expect(check.sources.reference).toMatchObject({ provider: "coingecko", name: "CoinGecko API", url: "https://www.coingecko.com/en/api" });
  });

  it("uses the aggregate when the on-chain pool has gone quiet (wrapped SOL's case)", async () => {
    const live = deps({
      aggregate: async () => ({ tokens: new Map([[MINT, listed(MINT, 1)], [USDC_MINT, listed(USDC_MINT, 1)]]), fetchedAt: "2026-12-08T12:00:00.000Z" }),
      tokenData: async () => ({ tokens: new Map([[MINT, token(MINT, "1", "2026-12-08T09:50:00.000Z")], [USDC_MINT, token(USDC_MINT, "1")]]), fetchedAt: "2026-12-08T12:00:00.000Z" }),
    });
    const check = await runExitCheck(POSITION, d("100"), 6, live);
    expect(check.reference.status).toBe("fresh");
    expect(check.reference.token?.basis).toBe("aggregate");
    expect(check.reference.reads.find((read) => read.basis === "onchain" && read.mint === MINT)?.stale).toBe(true);
    expect(check.passing).not.toBeNull();
  });

  it("falls back to a fresh on-chain price when the aggregate is old, and to the newer of two stale ones", async () => {
    const old = "2026-12-08T11:00:00.000Z";
    const oneStale = await runExitCheck(
      POSITION,
      d("100"),
      6,
      deps({ aggregate: async () => ({ tokens: new Map([[MINT, listed(MINT, 1.02, old)], [USDC_MINT, listed(USDC_MINT, 1)]]), fetchedAt: "2026-12-08T12:00:00.000Z" }) }),
    );
    expect(oneStale.reference.token).toMatchObject({ basis: "onchain", priceUsd: "1" });
    expect(oneStale.reference.status).toBe("fresh");

    const bothStale = await runExitCheck(
      POSITION,
      d("100"),
      6,
      deps({
        aggregate: async () => ({ tokens: new Map([[MINT, listed(MINT, 1.02, "2026-12-08T11:30:00.000Z")], [USDC_MINT, listed(USDC_MINT, 1)]]), fetchedAt: "2026-12-08T12:00:00.000Z" }),
        tokenData: async () => ({ tokens: new Map([[MINT, token(MINT, "1", old)], [USDC_MINT, token(USDC_MINT, "1")]]), fetchedAt: "2026-12-08T12:00:00.000Z" }),
      }),
    );
    expect(bothStale.reference.token).toMatchObject({ basis: "aggregate", observedAt: "2026-12-08T11:30:00.000Z", stale: true });
    expect(bothStale.reference.status).toBe("stale");
    expect(bothStale.passingGap).toBe("stale_reference");
  });

  it("records one read failing while the other answers, and the benchmark stands", async () => {
    const check = await runExitCheck(POSITION, d("100"), 6, deps({ aggregate: rateLimited }));
    expect(check.reference.status).toBe("fresh");
    expect(check.reference.token?.basis).toBe("onchain");
    expect(check.reference.error).toBeNull();
    expect(check.reference.failures).toEqual([{ basis: "aggregate", code: "rate_limit", message: "CoinGecko's rate limit was reached. Its data is unavailable for about a minute." }]);
  });
});

describe("pool evidence", () => {
  const SIG = "5".repeat(87);
  const pool = (address: string, dexId: string): OnchainPool => ({ ...POOL, id: `solana_${address}`, address, dexId, dexName: dexId });
  const ranked = [pool("RAY1", "raydium"), pool("PUMP1", "pumpswap"), pool("DAMM1", "meteora-damm-v2"), pool("PUMP2", "pumpswap"), pool("PUMP3", "pumpswap")];
  const removal = {
    id: "ev1",
    kind: "remove" as const,
    at: "2026-12-08T11:00:00.000Z",
    blockNumber: 1,
    txHash: SIG,
    fromAddress: OWNER,
    baseTokenAddress: MINT,
    baseTokenAmount: "131587980.65415",
    quoteTokenAddress: WSOL_MINT,
    quoteTokenAmount: "187.258906",
    baseTokenPriceUsd: "0.0001417",
    quoteTokenPriceUsd: "106.49",
    volumeUsd: "38593.231589",
  };

  it("asks for events only for the top pools on a DEX CoinGecko records, at most three, in rank order", async () => {
    const asked: string[] = [];
    const live = deps({
      pools: async () => ({ pools: ranked, fetchedAt: "2026-12-08T12:00:00.000Z" }),
      liquidityEvents: async (_network, address) => {
        asked.push(address);
        return { events: address === "PUMP1" ? [removal] : [], more: address === "PUMP1", fetchedAt: "2026-12-08T12:00:01.000Z" };
      },
    });
    const check = await runExitCheck(POSITION, d("100"), 6, live);
    expect(asked).toEqual(["PUMP1", "DAMM1", "PUMP2"]);
    expect(check.pools.events?.map((entry) => [entry.pool, entry.status])).toEqual([
      ["PUMP1", "ok"],
      ["DAMM1", "empty"],
      ["PUMP2", "empty"],
    ]);
    expect(check.pools.events?.[0]).toMatchObject({ dexId: "pumpswap", more: true, fetchedAt: "2026-12-08T12:00:01.000Z" });
    expect(check.pools.events?.[0]?.events[0]).toMatchObject({
      kind: "remove",
      txHash: SIG,
      txUrl: `https://solscan.io/tx/${SIG}`,
      baseTokenAmount: "131587980.65415",
      quoteTokenAmount: "187.258906",
      volumeUsd: "38593.231589",
    });
    expect(check.pools.pools[0]).toMatchObject({ accountUrl: "https://solscan.io/account/RAY1", transactions1h: { buys: 1, sells: 2 }, volume1hUsd: "12000" });
  });

  it("names a plan without events, a refusal, an unrecorded pool and a failure apart, and none of them touches the check", async () => {
    const failures: Record<string, Error> = {
      PUMP1: new CoinGeckoError("plan", "Liquidity events need a paid CoinGecko plan."),
      DAMM1: new CoinGeckoError("refused", "Refused.", 403),
      PUMP2: new CoinGeckoError("upstream", "CoinGecko answered 400.", 400),
    };
    const live = deps({
      pools: async () => ({ pools: [...ranked.slice(1, 4), pool("DAMM2", "meteora-damm-v2")], fetchedAt: "2026-12-08T12:00:00.000Z" }),
      liquidityEvents: async (_network, address) => {
        throw failures[address] ?? new CoinGeckoError("rate_limit", "Rate limited.", 429);
      },
    });
    const check = await runExitCheck(POSITION, d("100"), 6, live);
    expect(check.pools.events?.map((entry) => entry.status)).toEqual(["plan", "refused", "unsupported"]);
    expect(check.pools.status).toBe("ok");
    expect(check.status).toBe("complete");
  });

  it("asks for no events when no top pool is on a recorded DEX, or the pools could not be read", async () => {
    const asked = vi.fn(async () => ({ events: [], more: false, fetchedAt: "2026-12-08T12:00:00.000Z" }));
    expect((await runExitCheck(POSITION, d("100"), 6, deps({ liquidityEvents: asked }))).pools.events).toEqual([]);
    const failed = deps({
      liquidityEvents: asked,
      pools: async () => {
        throw new CoinGeckoError("upstream", "CoinGecko answered 502.", 502);
      },
    });
    expect((await runExitCheck(POSITION, d("100"), 6, failed)).pools.events).toEqual([]);
    expect(asked).not.toHaveBeenCalled();
  });
});

describe("positions", () => {
  const SOL: Holding = { mint: "SOL", decimals: 9, amount: "1250000000", sendable: "1249995000", tokenProgram: null, rentExemptLamports: "890880" };
  const describeNone = vi.fn(async () => ({ symbol: null, name: null, verified: false }));

  it("sizes native SOL as wrapped SOL, less the reserve", async () => {
    const read = vi.fn(async () => SOL);
    const position = await holdingPosition(OWNER, "SOL", { read, describe: describeNone });
    expect(read).toHaveBeenCalledWith(OWNER, "SOL");
    expect(position).toMatchObject({
      kind: "holding",
      mint: WSOL_MINT,
      native: true,
      symbol: "SOL",
      decimals: 9,
      amount: "1240000000",
      amountDecimal: "1.24",
      heldAmount: "1250000000",
      reservedAmount: "10000000",
      illustrative: false,
    });
  });

  it("treats the wrapped SOL mint as native SOL", async () => {
    const read = vi.fn(async () => SOL);
    await holdingPosition(OWNER, WSOL_MINT, { read, describe: describeNone });
    expect(read).toHaveBeenCalledWith(OWNER, "SOL");
  });

  it("sizes a token at what one swap can spend, keeps the rest as held, and names an unverified token by address", async () => {
    const read = vi.fn(async (): Promise<Holding> => ({ mint: MINT, decimals: 6, amount: "5000000", sendable: "4000000", tokenProgram: "Tokenkeg", rentExemptLamports: null }));
    const position = await holdingPosition(OWNER, MINT, { read, describe: describeNone });
    expect(position).toMatchObject({ mint: MINT, native: false, symbol: null, name: null, verified: false, amount: "4000000", amountDecimal: "4", heldAmount: "5000000", reservedAmount: null });
  });

  it("refuses a token the wallet does not hold, and USDC itself", async () => {
    expect(await holdingPosition(OWNER, MINT, { read: async () => null, describe: describeNone })).toMatchObject({ code: "not_held" });
    expect(await holdingPosition(OWNER, MINT, { read: async () => ({ mint: MINT, decimals: 6, amount: "0", sendable: "0", tokenProgram: null, rentExemptLamports: null }), describe: describeNone })).toMatchObject({ code: "not_held" });
    const read = vi.fn();
    expect(await holdingPosition(OWNER, USDC_MINT, { read, describe: describeNone })).toMatchObject({ code: "already_usdc" });
    expect(read).not.toHaveBeenCalled();
  });

  it("sizes a sample at its illustrative quantity with the mint's own decimals", async () => {
    const sample = sampleById("wif");
    if (sample === null) throw new Error("no wif sample");
    const position = await samplePosition(sample, async () => 6);
    expect(position).toMatchObject({ kind: "sample", sampleId: "wif", amount: "400000000000", amountDecimal: "400000", illustrative: true, balanceReadAt: null });
  });

  it("reads a mint's decimals from the chain once", async () => {
    const read = vi.fn(async () => ({ decimals: 5 }));
    const mint = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
    expect(await mintDecimals(mint, read)).toBe(5);
    expect(await mintDecimals(mint, read)).toBe(5);
    expect(read).toHaveBeenCalledTimes(1);
    expect(await mintDecimals(WSOL_MINT, read)).toBe(9);
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe("runExitScan", () => {
  const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
  const JUNK = "JunkMint1111111111111111111111111111111111";
  const tokens = [
    { mint: USDC_MINT, decimals: 6, amount: "250000000", sendable: "250000000" },
    { mint: MINT, decimals: 6, amount: "1000000000", sendable: "1000000000" },
    { mint: BONK, decimals: 5, amount: "50000000000", sendable: "50000000000" },
    { mint: JUNK, decimals: 9, amount: "1000000000000", sendable: "1000000000000" },
  ];
  /* 2.01 SOL: 2 SOL above the reserve, at $150 → $300. WIF 1,000 at $1 → $1,000. BONK 500,000 at $0.00002 → $10. JUNK unpriced. */
  function scanDeps(over: Partial<ScanDeps> = {}): ScanDeps & { quote: Mock<CheckDeps["quote"]> } {
    const base = deps({
      tokenData: async (_network, addresses) => ({
        tokens: new Map(
          [
            [WSOL_MINT, token(WSOL_MINT, "150")],
            [MINT, token(MINT, "1")],
            [BONK, token(BONK, "0.00002")],
            [USDC_MINT, token(USDC_MINT, "1")],
          ].filter(([address]) => addresses.includes(address as string)) as [string, OnchainTokenData][],
        ),
        fetchedAt: "2026-12-08T12:00:00.000Z",
      }),
      outs: { "2000000000": "297000000", "1000000000": "950000000", "50000000000": "9990000" },
    });
    return {
      ...base,
      readSol: async () => BigInt(2_010_000_000),
      readTokens: async () => tokens,
      describe: async (mints) => new Map(mints.map((mint) => [mint, mint === JUNK ? { symbol: null, name: null, verified: false } : { symbol: mint === MINT ? "WIF" : "Bonk", name: null, verified: true }])),
      ...over,
      quote: (over.quote as Mock<CheckDeps["quote"]> | undefined) ?? base.quote,
    };
  }

  it("quotes each eligible holding once for its full exit and ranks the costliest exit first", async () => {
    const live = scanDeps();
    const scan = await runExitScan(OWNER, d("100"), 6, live);

    expect(scan).toMatchObject({ kind: "exit_scan", estimate: "indicative", status: "complete", owner: OWNER, limit: 5 });
    /* USDC itself is never a row; JUNK has no route in the fixture. */
    expect(scan.rows.map((row) => [row.position.symbol ?? row.position.mint, row.state, row.step.shortfallBps])).toEqual([
      ["WIF", "measured", "500"],
      ["SOL", "measured", "100"],
      ["Bonk", "measured", "10"],
      [JUNK, "no_route", null],
    ]);
    expect(live.quote.mock.calls.map(([request]) => [request.inputMint, request.amount]).sort()).toEqual(
      [
        [WSOL_MINT, "2000000000"],
        [MINT, "1000000000"],
        [BONK, "50000000000"],
        [JUNK, "1000000000000"],
      ].sort(),
    );
    expect(scan.usdc?.priceUsd).toBe("1");
    expect(scan.others).toEqual([]);
    expect(scan.sources.balance.provider).toBe("solana");
  });

  it("prices every holding in one batched read with USDC beside them", async () => {
    const asked: string[][] = [];
    const live = scanDeps();
    const tokenData = live.tokenData;
    await runExitScan(OWNER, d("100"), 6, {
      ...live,
      tokenData: async (network, addresses) => {
        asked.push([...addresses]);
        return tokenData(network, addresses);
      },
    });
    expect(asked).toHaveLength(1);
    expect([...(asked[0] ?? [])].sort()).toEqual([BONK, JUNK, MINT, USDC_MINT, WSOL_MINT].sort());
  });

  it("labels an unpriced holding that Jupiter still quotes, and quotes only the five largest", async () => {
    const extra = Array.from({ length: 5 }, (_, index) => ({ mint: `Extra${index}${"1".repeat(38)}`, decimals: 6, amount: "1000000", sendable: "1000000" }));
    const live = scanDeps({
      readTokens: async () => [...tokens, ...extra],
      quote: vi.fn<CheckDeps["quote"]>(async (request) => quoteFor(request, "1000000")),
    });
    const scan = await runExitScan(OWNER, d("100"), 6, live);
    expect(live.quote).toHaveBeenCalledTimes(5);
    expect(scan.rows).toHaveLength(5);
    /* Three priced holdings, then the two first unpriced ones in pricing order (verified before unverified). */
    expect(scan.rows.filter((row) => row.state === "unpriced").map((row) => row.position.mint)).toEqual([`Extra0${"1".repeat(38)}`, `Extra1${"1".repeat(38)}`]);
    expect(scan.others).toHaveLength(4);
    expect(scan.others.at(-1)?.position.mint).toBe(JUNK);
    expect(scan.others.every((entry) => entry.referenceUsd === null)).toBe(true);
  });

  it("is an empty, complete scan for a wallet with nothing eligible, without asking anyone", async () => {
    const live = scanDeps({ readSol: async () => BigInt(5_000_000), readTokens: async () => [tokens[0] as (typeof tokens)[number]] });
    const tokenData = vi.fn(live.tokenData);
    const scan = await runExitScan(OWNER, d("100"), 6, { ...live, tokenData });
    expect(scan.rows).toEqual([]);
    expect(scan.status).toBe("complete");
    expect(tokenData).not.toHaveBeenCalled();
    expect(live.quote).not.toHaveBeenCalled();
  });

  it("keeps the rows that answered when one quote is rate-limited and CoinGecko is partly down", async () => {
    const live = scanDeps({
      aggregate: rateLimited,
      quote: vi.fn<CheckDeps["quote"]>(async (request) =>
        request.inputMint === BONK ? fail<IndicativeQuote>("jupiter", "RATE_LIMIT", "Rate limited.") : quoteFor(request, request.inputMint === MINT ? "990000000" : "1"),
      ),
    });
    const scan = await runExitScan(OWNER, d("100"), 6, live);
    expect(scan.status).toBe("partial");
    expect(scan.rows.find((row) => row.position.mint === BONK)?.state).toBe("unavailable");
    expect(scan.rows.find((row) => row.position.mint === MINT)?.state).toBe("measured");
    expect(scan.reference.failures.map((failure) => failure.basis)).toEqual(["aggregate"]);
  });
});
