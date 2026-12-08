import type { ExitCheck, ExitStep, PoolEvents, PoolRef } from "@/lib/exitWatch/types";

/* A whole exit check as the server makes one, for the seal, store and
   history tests. Test-only: nothing outside a *.test.ts imports it. */

export const FIXTURE_MINT = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
export const FIXTURE_USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const FIXTURE_POOL = "EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx";

export function fixtureStep(amount: string, amountDecimal: string, percents: number[], over: Partial<ExitStep> = {}): ExitStep {
  return {
    percents,
    amount,
    amountDecimal,
    status: "quoted",
    quote: {
      outAmount: "990000",
      outAmountDecimal: "0.99",
      minOutAmount: null,
      router: "iris",
      routeLabels: ["Raydium"],
      feeBps: 5,
      feeMint: FIXTURE_USDC,
      priceImpactPct: "0.2",
      requestId: `req-${amount}`,
      networkFees: null,
      quotedAt: "2026-12-08T12:00:00.000Z",
    },
    referenceUsd: "1",
    quotedUsd: "0.99",
    differenceUsd: "0.01",
    shortfallBps: "100",
    withinTolerance: true,
    error: null,
    ...over,
  };
}

export function fixturePool(over: Partial<PoolRef> = {}): PoolRef {
  return {
    id: `solana_${FIXTURE_POOL}`,
    address: FIXTURE_POOL,
    name: "WIF / SOL",
    dex: { id: "meteora-damm-v2", name: "Meteora DAMM v2" },
    baseTokenAddress: FIXTURE_MINT,
    quoteTokenAddress: "So11111111111111111111111111111111111111112",
    reserveUsd: "800000",
    volume24hUsd: "400000",
    transactions24h: { buys: 10, sells: 12, buyers: 8, sellers: 9 },
    transactions1h: { buys: 1, sells: 2, buyers: 1, sellers: 2 },
    volume1hUsd: "12000",
    priceChange24hPct: "-1",
    createdAt: "2024-01-01T00:00:00.000Z",
    url: `https://www.geckoterminal.com/solana/pools/${FIXTURE_POOL}`,
    accountUrl: `https://solscan.io/account/${FIXTURE_POOL}`,
    ...over,
  };
}

export function fixtureEvents(over: Partial<PoolEvents> = {}): PoolEvents {
  return { pool: FIXTURE_POOL, dexId: "meteora-damm-v2", status: "empty", events: [], more: false, fetchedAt: "2026-12-08T12:00:00.000Z", error: null, ...over };
}

export function fixtureCheck(over: Partial<ExitCheck> = {}): ExitCheck {
  const checkedAt = over.checkedAt ?? "2026-12-08T12:00:00.000Z";
  return {
    kind: "exit_check",
    estimate: "indicative",
    status: "complete",
    checkedAt,
    position: {
      kind: "sample",
      sampleId: "wif",
      mint: FIXTURE_MINT,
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
    },
    output: { mint: FIXTURE_USDC, symbol: "USDC", decimals: 6 },
    tolerance: { bps: "100" },
    reference: {
      status: "fresh",
      token: { basis: "onchain", mint: FIXTURE_MINT, priceUsd: "1", observedAt: checkedAt, observedBy: "provider", stale: false, reserveUsd: "1000000", volume24hUsd: "500000", change24hPct: "-1.5" },
      usdc: { basis: "onchain", mint: FIXTURE_USDC, priceUsd: "1", observedAt: checkedAt, observedBy: "provider", stale: false, reserveUsd: null, volume24hUsd: null, change24hPct: null },
      reads: [],
      failures: [],
      fetchedAt: checkedAt,
      url: `https://www.geckoterminal.com/solana/tokens/${FIXTURE_MINT}`,
      error: null,
    },
    pools: { status: "ok", pools: [fixturePool()], fetchedAt: checkedAt, error: null, events: [fixtureEvents({ fetchedAt: checkedAt })] },
    steps: [fixtureStep("500000000", "500", [50]), fixtureStep("1000000000", "1000", [100])],
    passing: { percents: [100], amount: "1000000000", amountDecimal: "1000", shortfallBps: "100" },
    passingGap: null,
    sources: {
      reference: { provider: "coingecko", name: "CoinGecko API", url: "https://www.coingecko.com/en/api", detail: "On-chain data powered by CoinGecko API (paid plan)" },
      pools: { provider: "coingecko", name: "CoinGecko API", url: "https://www.coingecko.com/en/api", detail: "Top pools by token address" },
      quotes: { provider: "jupiter", name: "Jupiter", url: "https://jup.ag", detail: "Ultra order, quote only" },
      balance: null,
    },
    ...over,
  };
}
