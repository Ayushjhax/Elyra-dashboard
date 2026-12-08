import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* Jupiter's quote-only order, for Exit Watch: no wallet named, nothing
   signable, and the answer held to the exact question. Upstream is mocked;
   nothing here calls Jupiter. */

const WIF = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const ASK = { inputMint: WIF, outputMint: USDC, amount: "400000000000" };

/** A quote-only /swap/v2/order body as Jupiter returns it without a taker. */
const ORDER = {
  mode: "ultra",
  inputMint: WIF,
  outputMint: USDC,
  inAmount: "400000000000",
  outAmount: "161234567890",
  otherAmountThreshold: "160428394550",
  swapMode: "ExactIn",
  slippageBps: 50,
  priceImpact: -0.4213,
  priceImpactPct: "-0.004213",
  routePlan: [{ swapInfo: { label: "Meteora DLMM" }, percent: 70 }, { swapInfo: { label: "Raydium CLMM" }, percent: 30 }],
  feeBps: 5,
  feeMint: USDC,
  router: "iris",
  transaction: null,
  requestId: "019aa1b2-quote",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("JUPITER_API_KEY", "test-key-not-a-real-credential");
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const { resetProviderHealth, clearProviderCache } = await import("@/lib/providers/http");
  resetProviderHealth();
  clearProviderCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("jupiterIndicativeQuote", () => {
  it("asks for the pair and amount with no taker, and reads the quote", async () => {
    fetchMock.mockResolvedValue(json(ORDER));
    const { jupiterIndicativeQuote } = await import("@/lib/providers/jupiter");
    const result = await jupiterIndicativeQuote(ASK);

    const [url, init] = fetchMock.mock.calls[0] as [string, { headers: Record<string, string> }];
    const asked = new URL(url);
    expect(asked.pathname).toBe("/swap/v2/order");
    expect(asked.searchParams.get("inputMint")).toBe(WIF);
    expect(asked.searchParams.get("outputMint")).toBe(USDC);
    expect(asked.searchParams.get("amount")).toBe("400000000000");
    /* No wallet named, so nothing comes back that could be signed. */
    expect(asked.searchParams.has("taker")).toBe(false);
    expect(url).not.toContain("test-key");
    expect(init.headers["x-api-key"]).toBe("test-key-not-a-real-credential");

    expect(result.ok).toBe(true);
    expect(result.data).toMatchObject({
      inAmount: "400000000000",
      outAmount: "161234567890",
      minOutAmount: "160428394550",
      /* Jupiter's `priceImpact` is already percent; the deprecated fraction is ignored. */
      priceImpactPct: "-0.4213",
      feeBps: 5,
      feeMint: USDC,
      router: "iris",
      routeLabels: ["Meteora DLMM", "Raydium CLMM"],
      requestId: "019aa1b2-quote",
    });
  });

  it("names no route at this size in its own words, never Jupiter's body", async () => {
    fetchMock.mockResolvedValue(json({ error: "Failed to get quotes" }, 400));
    const { jupiterIndicativeQuote } = await import("@/lib/providers/jupiter");
    const result = await jupiterIndicativeQuote(ASK);
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("NOT_FOUND");
    expect(result.error?.message).toBe("Jupiter found no route for this pair at this size.");
    /* Not retried: no route is an answer, not a blip. */
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("calls an unknown mint an invalid request", async () => {
    fetchMock.mockResolvedValue(json({ error: "So1111 is not a valid token mint" }, 400));
    const { jupiterIndicativeQuote } = await import("@/lib/providers/jupiter");
    const result = await jupiterIndicativeQuote(ASK);
    expect(result.error?.code).toBe("INVALID_REQUEST");
    expect(result.error?.message).not.toContain("So1111");
  });

  it("refuses an answer for another amount, pair or mode", async () => {
    const { jupiterIndicativeQuote } = await import("@/lib/providers/jupiter");
    for (const wrong of [{ inAmount: "1" }, { outputMint: WIF }, { swapMode: "ExactOut" }]) {
      fetchMock.mockResolvedValueOnce(json({ ...ORDER, ...wrong }));
      const result = await jupiterIndicativeQuote(ASK);
      expect(result.ok).toBe(false);
      expect(result.error?.code).toBe("UPSTREAM_UNAVAILABLE");
    }
  });

  it("treats a zero or missing output as no route", async () => {
    const { jupiterIndicativeQuote } = await import("@/lib/providers/jupiter");
    for (const wrong of [{ outAmount: "0" }, { outAmount: undefined }, { outAmount: "1.5" }]) {
      fetchMock.mockResolvedValueOnce(json({ ...ORDER, ...wrong }));
      const result = await jupiterIndicativeQuote(ASK);
      expect(result.error?.code).toBe("NOT_FOUND");
    }
  });

  it("refuses an amount that is not a positive integer before asking", async () => {
    const { jupiterIndicativeQuote } = await import("@/lib/providers/jupiter");
    for (const amount of ["0", "-5", "1.5", "", "1e9"]) {
      const result = await jupiterIndicativeQuote({ ...ASK, amount });
      expect(result.error?.code).toBe("INVALID_REQUEST");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("works without a key, sending no key header", async () => {
    vi.stubEnv("JUPITER_API_KEY", "");
    fetchMock.mockResolvedValue(json(ORDER));
    const { jupiterIndicativeQuote } = await import("@/lib/providers/jupiter");
    const result = await jupiterIndicativeQuote(ASK);
    const [, init] = fetchMock.mock.calls[0] as [string, { headers: Record<string, string> }];
    expect(init.headers["x-api-key"]).toBeUndefined();
    expect(result.ok).toBe(true);
  });
});

describe("parseIndicativeQuote", () => {
  it("keeps fields it cannot read as null rather than inventing them", async () => {
    const { parseIndicativeQuote } = await import("@/lib/providers/jupiter");
    const parsed = parseIndicativeQuote(
      { inputMint: WIF, outputMint: USDC, inAmount: ASK.amount, outAmount: "5", priceImpact: "n/a", routePlan: [{ swapInfo: {} }] },
      ASK,
      "2026-12-08T12:00:00.000Z",
    );
    expect(parsed).toEqual({
      ok: true,
      quote: {
        inputMint: WIF,
        outputMint: USDC,
        inAmount: ASK.amount,
        outAmount: "5",
        minOutAmount: null,
        priceImpactPct: null,
        feeBps: null,
        feeMint: null,
        router: null,
        routeLabels: [],
        requestId: null,
        networkFees: null,
        quotedAt: "2026-12-08T12:00:00.000Z",
      },
    });
  });
});

describe("networkFeesOf", () => {
  it("treats zero fees with no payer as not priced, which is what a quote with no wallet carries", async () => {
    const { networkFeesOf } = await import("@/lib/providers/jupiter");
    expect(networkFeesOf({})).toBeNull();
    expect(
      networkFeesOf({ signatureFeeLamports: 0, signatureFeePayer: null, prioritizationFeeLamports: 0, prioritizationFeePayer: null, rentFeeLamports: 0, rentFeePayer: null }),
    ).toBeNull();
  });

  it("reports fees Jupiter priced, totalled exactly, with who pays them", async () => {
    const { networkFeesOf } = await import("@/lib/providers/jupiter");
    expect(
      networkFeesOf({ signatureFeeLamports: 5000, signatureFeePayer: "Payer1", prioritizationFeeLamports: "120000", rentFeeLamports: 2039280, rentFeePayer: "Payer1" }),
    ).toEqual({ signatureLamports: "5000", prioritizationLamports: "120000", rentLamports: "2039280", totalLamports: "2164280", payer: "Payer1" });
    /* A named payer is enough, even at zero: Jupiter computed them for someone. */
    expect(networkFeesOf({ signatureFeeLamports: 0, signatureFeePayer: "Payer2" })).toMatchObject({ totalLamports: "0", payer: "Payer2" });
  });

  it("ignores amounts it cannot read rather than guessing", async () => {
    const { networkFeesOf } = await import("@/lib/providers/jupiter");
    expect(networkFeesOf({ signatureFeeLamports: -5 as never, prioritizationFeeLamports: "1.5", rentFeeLamports: "abc" })).toBeNull();
    expect(networkFeesOf({ signatureFeeLamports: "5000", prioritizationFeeLamports: "x" })).toMatchObject({ signatureLamports: "5000", prioritizationLamports: "0", totalLamports: "5000", payer: null });
  });
});
