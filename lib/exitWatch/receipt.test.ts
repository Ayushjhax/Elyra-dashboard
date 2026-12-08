import { describe, expect, it } from "vitest";
import { judge, receiptFigures, solOutflows, type OrderTerms, type TransactionFacts } from "@/lib/exitWatch/receipt";
import type { SaleReference } from "@/lib/exitWatch/sale";
import { SYSTEM, TIP, TOKEN, USDC, USDT, WALLET_WSOL_TEMP, WIF, WSOL, transferData } from "@/lib/exitWatch/__fixtures__/receipt";
import { OTHER_WALLET, WALLET } from "@/lib/exitWatch/__fixtures__/sale";

/* What a landed transaction proves about an Exit Watch order, and the three
   figures a receipt shows. Pure: facts in, verdict out. The figures'
   expected values were worked out apart from this code, with Python's
   Decimal at 60 digits. */

const DIGEST = "a".repeat(64);
const SIGNATURE = "5".repeat(88);

const ORDER: OrderTerms = { owner: WALLET, signature: SIGNATURE, transactionDigest: DIGEST, inputMint: WIF, native: false, inAmount: "250000000", outputMint: USDC };

function facts(over: Partial<TransactionFacts> = {}): TransactionFacts {
  return {
    decodable: true,
    recorded: true,
    firstSignature: SIGNATURE,
    digest: DIGEST,
    feePayer: WALLET,
    signers: [WALLET],
    err: null,
    slot: 389_120_455,
    blockTime: "2026-12-08T11:26:40.000Z",
    feeLamports: "5000",
    walletChanges: [
      { mint: WIF, decimals: 6, delta: "-250000000" },
      { mint: USDC, decimals: 6, delta: "246498112" },
    ],
    walletLamports: "-5000",
    rentLamports: "0",
    solFlows: { wrapped: "0", other: "0" },
    ...over,
  };
}

describe("judge", () => {
  it("verifies the order's own transaction: exact input out, USDC in, nothing else", () => {
    expect(judge(ORDER, facts())).toEqual({ status: "verified", code: null, inputDebit: "250000000", outputCredit: "246498112", otherSolLamports: "0" });
  });

  it("keeps SOL paid beyond the fee and deposits apart from the USDC, and still verifies", () => {
    /* A new USDC account's rent and a 0.001 SOL tip: neither is the sale's USDC. */
    const verdict = judge(ORDER, facts({ walletLamports: String(-5000 - 2_039_280 - 1_000_000), rentLamports: "2039280" }));
    expect(verdict).toMatchObject({ status: "verified", outputCredit: "246498112", otherSolLamports: "1000000" });
  });

  it("rejects a signature whose transaction is not the order's bytes", () => {
    expect(judge(ORDER, facts({ digest: "b".repeat(64) }))).toMatchObject({ status: "rejected", code: "other_transaction" });
    expect(judge(ORDER, facts({ firstSignature: "4".repeat(88) }))).toMatchObject({ status: "rejected", code: "other_transaction" });
    /* A version-1 transaction is never one Elyra built. */
    expect(judge(ORDER, facts({ decodable: false, digest: null, firstSignature: null }))).toMatchObject({ status: "rejected", code: "other_transaction" });
  });

  it("rejects another signer or fee payer", () => {
    expect(judge(ORDER, facts({ feePayer: OTHER_WALLET, signers: [OTHER_WALLET] }))).toMatchObject({ status: "rejected", code: "other_signer" });
    expect(judge(ORDER, facts({ feePayer: OTHER_WALLET, signers: [OTHER_WALLET, WALLET] }))).toMatchObject({ status: "rejected", code: "other_signer" });
  });

  it("calls a landed failure failed, before reading any amounts", () => {
    expect(judge(ORDER, facts({ err: { InstructionError: [2, { Custom: 6001 }] }, walletChanges: [] }))).toMatchObject({ status: "failed", code: "onchain_error" });
  });

  it("rejects the wrong input mint, the wrong size and a missing USDC credit", () => {
    expect(judge(ORDER, facts({ walletChanges: [{ mint: USDT, decimals: 6, delta: "-250000000" }, { mint: USDC, decimals: 6, delta: "1" }] }))).toMatchObject({
      status: "rejected",
      code: "wrong_input",
    });
    expect(judge(ORDER, facts({ walletChanges: [{ mint: WIF, decimals: 6, delta: "-200000000" }, { mint: USDC, decimals: 6, delta: "197000000" }] }))).toMatchObject({
      status: "rejected",
      code: "size_mismatch",
      inputDebit: "200000000",
    });
    expect(judge(ORDER, facts({ walletChanges: [{ mint: WIF, decimals: 6, delta: "-250000000" }, { mint: USDT, decimals: 6, delta: "246000000" }] }))).toMatchObject({
      status: "rejected",
      code: "no_usdc_credit",
    });
  });

  it("will not state a sale that also moved another token", () => {
    const verdict = judge(ORDER, facts({ walletChanges: [...facts().walletChanges, { mint: USDT, decimals: 6, delta: "-1" }] }));
    expect(verdict).toMatchObject({ status: "unsupported", code: "extra_movements", outputCredit: "246498112" });
  });

  it("reads no outcome without an execution record", () => {
    expect(judge(ORDER, facts({ recorded: false }))).toMatchObject({ status: "unsupported", code: "no_record" });
  });

  describe("native SOL", () => {
    const SOL_ORDER: OrderTerms = { ...ORDER, inputMint: WSOL, native: true, inAmount: "2000000000" };
    const sold = { walletChanges: [{ mint: USDC, decimals: 6, delta: "246498112" }] };

    it("verifies when the lamports less the fee and deposits are exactly the order's input", () => {
      expect(judge(SOL_ORDER, facts({ ...sold, walletLamports: String(-2_000_000_000 - 5000) }))).toMatchObject({ status: "verified", inputDebit: "2000000000", otherSolLamports: "0" });
    });

    it("tells a tip from the SOL sold by the transaction's own transfers", () => {
      const tipped = facts({ ...sold, walletLamports: String(-2_000_000_000 - 5000 - 1_000_000), solFlows: { wrapped: "2000000000", other: "1000000" } });
      expect(judge(SOL_ORDER, tipped)).toMatchObject({ status: "verified", inputDebit: "2000000000", otherSolLamports: "1000000" });
    });

    it("states nothing when the SOL that left is not explained", () => {
      const unexplained = facts({ ...sold, walletLamports: String(-2_000_000_000 - 5000 - 777), solFlows: { wrapped: "2000000000", other: "0" } });
      expect(judge(SOL_ORDER, unexplained)).toMatchObject({ status: "unsupported", code: "sol_unaccounted", inputDebit: "2000000777" });
      expect(judge(SOL_ORDER, facts({ ...sold, walletLamports: null }))).toMatchObject({ status: "unsupported", code: "sol_unaccounted" });
    });
  });
});

describe("solOutflows", () => {
  it("counts a transfer into an account the transaction syncs as wrapped SOL as the sale, and any other as paid out", () => {
    const flows = solOutflows(
      [
        { programId: SYSTEM, accounts: [WALLET, WALLET_WSOL_TEMP], data: Uint8Array.from(transferData(2_000_000_000)) },
        { programId: TOKEN, accounts: [WALLET_WSOL_TEMP], data: Uint8Array.from([17]) },
        { programId: SYSTEM, accounts: [WALLET, TIP], data: Uint8Array.from(transferData(1_000_000)) },
        /* Not the wallet's: ignored. */
        { programId: SYSTEM, accounts: [OTHER_WALLET, TIP], data: Uint8Array.from(transferData(5)) },
        /* Not a transfer (CreateAccount is instruction 0): ignored. */
        { programId: SYSTEM, accounts: [WALLET, TIP], data: Uint8Array.from([0, 0, 0, 0, ...transferData(9).slice(4)]) },
      ],
      WALLET,
    );
    expect(flows).toEqual({ wrapped: "2000000000", other: "1000000" });
  });

  it("reads lamports above 2^53 exactly", () => {
    const flows = solOutflows([{ programId: SYSTEM, accounts: [WALLET, TIP], data: Uint8Array.from(transferData(BigInt("18446744073709551615"))) }], WALLET);
    expect(flows.other).toBe("18446744073709551615");
  });
});

describe("receiptFigures", () => {
  const benchmark: SaleReference = {
    status: "fresh",
    token: { basis: "aggregate", mint: WIF, priceUsd: "0.9984", observedAt: "2026-12-08T11:24:10.000Z", observedBy: "provider", stale: false, reserveUsd: null, volume24hUsd: null, change24hPct: null },
    usdc: { basis: "aggregate", mint: USDC, priceUsd: "0.9998", observedAt: "2026-12-08T11:24:05.000Z", observedBy: "provider", stale: false, reserveUsd: null, volume24hUsd: null, change24hPct: null },
    fetchedAt: "2026-12-08T11:24:50.000Z",
  };
  const order = {
    inAmount: "250000000",
    outAmount: "246512034",
    minOutAmount: "245279473",
    quotedAt: "2026-12-08T11:24:51.000Z",
    router: "iris",
    routeLabels: ["Meteora DAMM v2"],
    feeBps: 5,
    priceImpactPct: "0.118",
    networkFees: { signatureLamports: "5000", prioritizationLamports: "41250", rentLamports: "0", totalLamports: "46250", payer: WALLET },
    benchmark,
  };

  it("sets the benchmark, the quote and the fill side by side in USDC, with the gaps between them", () => {
    const figures = receiptFigures({ order, inputDecimals: 6, outputDecimals: 6, fill: { outputCredit: "246498112", blockTime: "2026-12-08T11:26:40.000Z", slot: 389_120_455 } });
    expect(figures.unit).toBe("USDC");
    expect(figures.input).toEqual({ amount: "250000000", amountDecimal: "250", decimals: 6 });
    /* 250 × 0.9984 ÷ 0.9998, to the USDC's six places. */
    expect(figures.benchmark).toMatchObject({ usdc: "249.64993", tokenPriceUsd: "0.9984", usdcPriceUsd: "0.9998", observedAt: "2026-12-08T11:24:10.000Z", basis: "aggregate" });
    expect(figures.quote).toMatchObject({ usdc: "246.512034", minUsdc: "245.279473", quotedAt: "2026-12-08T11:24:51.000Z", feeBps: 5, estimatedNetworkLamports: "46250" });
    /* The fill is the USDC that arrived — the network fee is SOL and is not taken from it. */
    expect(figures.fill).toEqual({ usdc: "246.498112", at: "2026-12-08T11:26:40.000Z", slot: 389_120_455 });
    expect(figures.benchmarkToQuote).toEqual({ usdc: "-3.137896", bps: "-125.69" });
    expect(figures.quoteToFill).toEqual({ usdc: "-0.013922", bps: "-0.56" });
    expect(figures.benchmarkToFill).toEqual({ usdc: "-3.151818", bps: "-126.25" });
  });

  it("has no fill and no quote-to-fill gap until the receipt is verified", () => {
    const figures = receiptFigures({ order, inputDecimals: 6, outputDecimals: 6, fill: null });
    expect(figures.fill).toBeNull();
    expect(figures.quoteToFill).toBeNull();
    expect(figures.benchmarkToQuote).toEqual({ usdc: "-3.137896", bps: "-125.69" });
  });

  it("says why there is no benchmark, rather than inventing one", () => {
    expect(receiptFigures({ order: { ...order, benchmark: null }, inputDecimals: 6, outputDecimals: 6, fill: null }).benchmark).toEqual({ usdc: null, reason: "not_read" });
    expect(receiptFigures({ order: { ...order, benchmark: { ...benchmark, usdc: null } }, inputDecimals: 6, outputDecimals: 6, fill: null }).benchmark).toEqual({ usdc: null, reason: "no_usdc_price" });
    const noToken = receiptFigures({ order: { ...order, benchmark: { ...benchmark, token: null } }, inputDecimals: 6, outputDecimals: 6, fill: null });
    expect(noToken.benchmark).toEqual({ usdc: null, reason: "no_token_price" });
    expect(noToken.benchmarkToQuote).toBeNull();
  });
});
