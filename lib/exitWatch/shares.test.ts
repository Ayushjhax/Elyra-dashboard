import { describe, expect, it, vi } from "vitest";
import { parseDec, type Dec } from "@/lib/exitWatch/decimal";
import { runExitCheck, samplePosition, shareTickerOf, USDC_MINT, type CheckDeps, type ShareDeps } from "@/lib/exitWatch/check";
import { chooseReading } from "@/lib/exitWatch/engine";
import { sampleById } from "@/lib/exitWatch/samples";
import { benchmarkFor, multiplierAt, scaledUiAmountOf, times, tokenizedShareOf } from "@/lib/exitWatch/shares";
import type { OnchainTokenData, TokenQuote } from "@/lib/market/coingecko/parse";
import type { IndicativeQuote } from "@/lib/providers/jupiter";
import { fail, ok } from "@/lib/providers/types";
import { assetByMint } from "@/lib/trade";

/* A tokenized Nasdaq share in the same exit check as any token: judged
   against CoinGecko's on-chain price of the token, its exit arithmetic in
   the mint's stored units, and the share behind it set beside the check
   without touching a figure in it. Nothing here reaches a network. */

const NOW = Date.parse("2026-12-08T12:00:00.000Z");
const NVDAX = "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh";
const WIF = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const d = (text: string): Dec => parseDec(text) as Dec;

/** NVDAx's extension as the RPC parsed it on 2026-12-08: the new multiplier took over on 2 December. */
const NVDAX_SCALED = {
  extension: "scaledUiAmountConfig",
  state: {
    authority: "S7vYFFWH6BjJyEsdrPQpqpYTqLTrPRK6KW3VwsJuRaS",
    multiplier: "1.001701196801074",
    newMultiplier: "1.0028200945446666",
    newMultiplierEffectiveTimestamp: 1796175000,
  },
};

describe("tokenized shares on the verified list", () => {
  it("are Backed's and Ondo's securities, each with the share it stands for", () => {
    expect(tokenizedShareOf(assetByMint(NVDAX))).toEqual({ issuer: "backed", ticker: "NVDA" });
    expect(tokenizedShareOf(assetByMint("gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo"))).toEqual({ issuer: "ondo", ticker: "NVDA" });
    expect(tokenizedShareOf(assetByMint(WIF))).toBeNull();
    expect(tokenizedShareOf(null)).toBeNull();
  });

  it("carry their share's ticker on the position, for the company's mark; a coin carries nothing", async () => {
    expect(shareTickerOf(NVDAX)).toEqual({ shareTicker: "NVDA" });
    expect(shareTickerOf(WIF)).toEqual({});
    expect((await samplePosition(sampleById("nvdax")!, async () => 8)).shareTicker).toBe("NVDA");
    expect("shareTicker" in (await samplePosition(sampleById("wif")!, async () => 6))).toBe(false);
  });

  it("are benchmarked on-chain first; everything else keeps the aggregate first", () => {
    expect(benchmarkFor(true)).toBe("onchain");
    expect(benchmarkFor(false)).toBe("aggregate");
    const reads = [
      { basis: "aggregate" as const, stale: false, observedAt: "2026-12-08T11:59:30.000Z", priceUsd: "129.61" },
      { basis: "onchain" as const, stale: false, observedAt: "2026-12-08T11:59:00.000Z", priceUsd: "129.24" },
    ];
    expect(chooseReading(reads, "onchain")?.priceUsd).toBe("129.24");
    expect(chooseReading(reads)?.priceUsd).toBe("129.61");
    /* A stale on-chain price gives way to a fresh aggregate, as the aggregate does to the on-chain price elsewhere. */
    expect(chooseReading([reads[0]!, { ...reads[1]!, stale: true }], "onchain")?.priceUsd).toBe("129.61");
  });
});

describe("the multiplier", () => {
  it("is read from the extension exactly as the mint states it, or not at all", () => {
    expect(scaledUiAmountOf([{ extension: "tokenMetadata", state: {} }, NVDAX_SCALED])).toEqual({
      multiplier: "1.001701196801074",
      newMultiplier: "1.0028200945446666",
      newMultiplierEffectiveTimestamp: 1796175000,
    });
    expect(scaledUiAmountOf([])).toBeNull();
    expect(scaledUiAmountOf([{ extension: "scaledUiAmountConfig", state: { multiplier: "0", newMultiplier: "1", newMultiplierEffectiveTimestamp: 0 } }])).toBeNull();
    expect(scaledUiAmountOf([{ extension: "scaledUiAmountConfig", state: { multiplier: "1", newMultiplier: "x", newMultiplierEffectiveTimestamp: 0 } }])).toBeNull();
    expect(scaledUiAmountOf([{ extension: "scaledUiAmountConfig", state: { multiplier: 1, newMultiplier: 1.5, newMultiplierEffectiveTimestamp: 0 } }])).toEqual({
      multiplier: "1",
      newMultiplier: "1.5",
      newMultiplierEffectiveTimestamp: 0,
    });
  });

  it("follows Token-2022's rule: the new one from its effective time, the current one before", () => {
    const config = scaledUiAmountOf([NVDAX_SCALED]);
    expect(multiplierAt(config, NOW)).toEqual({ multiplier: "1.0028200945446666", scaled: true, next: null });
    expect(multiplierAt(config, 1796175000 * 1000 - 1)).toEqual({
      multiplier: "1.001701196801074",
      scaled: true,
      next: { multiplier: "1.0028200945446666", from: "2026-12-02T01:30:00.000Z" },
    });
    expect(multiplierAt(config, 1796175000 * 1000)).toMatchObject({ multiplier: "1.0028200945446666", next: null });
    /* TSLAx: no change scheduled. */
    expect(multiplierAt({ multiplier: "1", newMultiplier: "1", newMultiplierEffectiveTimestamp: 0 }, NOW)).toEqual({ multiplier: "1", scaled: true, next: null });
    expect(multiplierAt(null, NOW)).toEqual({ multiplier: "1", scaled: false, next: null });
  });

  it("turns tokens into shares, and shares into dollars, exactly", () => {
    expect(times("1000", "1.0028200945446666")).toBe("1002.8200945446666");
    expect(times("1002.8200945446666", "128.77")).toBe("129133.143574516718082");
    expect(times("1000", "nope")).toBeNull();
  });
});

describe("an exit check of the NVDAX sample", () => {
  function token(address: string, priceUsd: string): OnchainTokenData {
    return { address, priceUsd, reserveUsd: "3935251", volume24hUsd: "7647712", change24hPct: "0.4", observedAt: "2026-12-08T11:59:00.000Z", observedBy: "provider" };
  }
  function listed(address: string, priceUsd: number): TokenQuote {
    return { address, priceUsd, change24hPct: 0.5, observedAt: "2026-12-08T11:59:30.000Z", observedBy: "provider", basis: "aggregate" };
  }

  /* Every size 10 bps under CoinGecko's on-chain 129.24, so the on-chain benchmark reads exactly 10 bps. */
  const OUTS: Record<string, string> = {
    "10000000000": "12911076000",
    "25000000000": "32277690000",
    "50000000000": "64555380000",
    "75000000000": "96833070000",
    "100000000000": "129110760000",
  };

  function deps(shares: ShareDeps): CheckDeps {
    return {
      aggregate: async () => ({ tokens: new Map([[NVDAX, listed(NVDAX, 129.61)], [USDC_MINT, listed(USDC_MINT, 1)], [WIF, listed(WIF, 0.124)]]), fetchedAt: "2026-12-08T12:00:00.000Z" }),
      /* GeckoTerminal's USDC from junk pools, below its peg: the aggregate still decides USDC. */
      tokenData: async () => ({
        tokens: new Map([[NVDAX, token(NVDAX, "129.24")], [USDC_MINT, token(USDC_MINT, "0.9979")], [WIF, token(WIF, "0.1236")]]),
        fetchedAt: "2026-12-08T12:00:00.000Z",
      }),
      pools: async () => ({ pools: [], fetchedAt: "2026-12-08T12:00:00.000Z" }),
      liquidityEvents: async () => ({ events: [], more: false, fetchedAt: "2026-12-08T12:00:00.000Z" }),
      quote: async (request) => {
        const out = OUTS[request.amount];
        return out === undefined ? fail<IndicativeQuote>("jupiter", "NOT_FOUND", "No route.") : ok<IndicativeQuote>({ ...quoteOf(request.amount, out) }, "jupiter");
      },
      source: () => ({ plan: "pro", name: "CoinGecko API", url: "https://www.coingecko.com/en/api", detail: "On-chain data powered by CoinGecko API (paid plan)" }),
      now: () => NOW,
      shares,
    };
  }

  function quoteOf(inAmount: string, outAmount: string): IndicativeQuote {
    return {
      inputMint: NVDAX,
      outputMint: USDC_MINT,
      inAmount,
      outAmount,
      minOutAmount: null,
      priceImpactPct: "0.003",
      feeBps: 0,
      feeMint: USDC_MINT,
      router: "jupiterz",
      routeLabels: ["JupiterZ"],
      requestId: `req-${inAmount}`,
      networkFees: null,
      quotedAt: "2026-12-08T12:00:00.000Z",
    };
  }

  const priced: ShareDeps["sharePrice"] = async () => ({
    ok: true,
    feed: "Equity.US.NVDA/USD",
    priceUsd: "128.77",
    source: "yahoo",
    publishedAt: "2026-12-08T11:59:56.000Z",
    session: "regular",
  });

  async function position() {
    return samplePosition(sampleById("nvdax")!, async () => 8);
  }

  it("is a verified 1,000-token sample in the mint's stored units", async () => {
    expect(await position()).toMatchObject({ kind: "sample", mint: NVDAX, symbol: "NVDAX", decimals: 8, amount: "100000000000", amountDecimal: "1000" });
  });

  it("judges the exit against the token's on-chain price, and USDC by its aggregate", async () => {
    const check = await runExitCheck(await position(), d("100"), 6, deps({ mint: async () => ({ extensions: [NVDAX_SCALED] }), sharePrice: priced }));
    expect(check.reference.token).toMatchObject({ basis: "onchain", priceUsd: "129.24" });
    expect(check.reference.usdc).toMatchObject({ basis: "aggregate", priceUsd: "1" });
    expect(check.steps.map((step) => step.shortfallBps)).toEqual(["10", "10", "10", "10", "10"]);
    expect(check.passing).toMatchObject({ percents: [100], amountDecimal: "1000" });
    expect(check.sources.reference.detail).toContain("the token's on-chain price");
  });

  it("sets the share beside the check: shares from the mint, the share's price with its source, time and session", async () => {
    const check = await runExitCheck(await position(), d("100"), 6, deps({ mint: async () => ({ extensions: [NVDAX_SCALED] }), sharePrice: priced }));
    expect(check.status).toBe("complete");
    expect(check.shares).toEqual({
      issuer: "backed",
      ticker: "NVDA",
      multiplier: "1.0028200945446666",
      scaled: true,
      next: null,
      shares: "1002.8200945446666",
      readAt: "2026-12-08T12:00:00.000Z",
      mintError: null,
      share: {
        priceUsd: "128.77",
        source: "yahoo",
        feed: "Equity.US.NVDA/USD",
        publishedAt: "2026-12-08T11:59:56.000Z",
        session: "regular",
        positionUsd: "129133.143574516718082",
      },
      shareError: null,
      sources: {
        multiplier: expect.objectContaining({ provider: "solana" }),
        share: expect.objectContaining({ provider: "yahoo", name: "Yahoo Finance" }),
      },
    });
  });

  it("keeps the check whole when the mint or the share's price cannot be read", async () => {
    const check = await runExitCheck(
      await position(),
      d("100"),
      6,
      deps({
        mint: async () => Promise.reject(new Error("rpc down")),
        sharePrice: async () => ({ ok: false, code: "unconfigured", message: "Share prices are not configured on this server." }),
      }),
    );
    expect(check.status).toBe("complete");
    expect(check.steps.map((step) => step.shortfallBps)).toEqual(["10", "10", "10", "10", "10"]);
    expect(check.shares).toMatchObject({
      multiplier: null,
      shares: null,
      readAt: null,
      mintError: { code: "mint_unreadable" },
      share: null,
      shareError: { code: "unconfigured" },
      sources: { share: null },
    });
  });

  it("reads nothing about shares for a token that is not one", async () => {
    const mint = vi.fn(async () => ({ extensions: [NVDAX_SCALED] }));
    const sharePrice = vi.fn(priced);
    const wif = await samplePosition(sampleById("wif")!, async () => 6);
    const check = await runExitCheck(wif, d("100"), 6, deps({ mint, sharePrice }));
    expect(check).not.toHaveProperty("shares");
    expect(check.reference.token).toMatchObject({ basis: "aggregate" });
    expect(mint).not.toHaveBeenCalled();
    expect(sharePrice).not.toHaveBeenCalled();
  });
});
