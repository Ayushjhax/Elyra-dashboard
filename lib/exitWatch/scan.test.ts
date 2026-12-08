import { describe, expect, it } from "vitest";
import { parseDec, type Dec } from "@/lib/exitWatch/decimal";
import { pickScanned, pricingOrder, rankRows, referenceValue, scanCandidates, scanState, SCAN_LIMIT } from "@/lib/exitWatch/scan";
import type { ExitPosition, ExitStep, ScanRow } from "@/lib/exitWatch/types";

/* The wallet scan's rules: what is eligible, what gets priced and quoted,
   and in what order the answers are shown. */

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const WSOL = "So11111111111111111111111111111111111111112";
const d = (text: string): Dec => parseDec(text) as Dec;
const named = (mint: string) => (mint.startsWith("V") ? { symbol: mint.slice(0, 4), name: `Token ${mint.slice(0, 4)}`, verified: true } : { symbol: null, name: null, verified: false });

function position(mint: string, amount: string, decimals = 6, verified = true): ExitPosition {
  return {
    kind: "holding",
    sampleId: null,
    mint,
    native: mint === WSOL,
    symbol: verified ? mint.slice(0, 4) : null,
    name: null,
    verified,
    decimals,
    amount,
    amountDecimal: amount,
    heldAmount: null,
    reservedAmount: null,
    illustrative: false,
    balanceReadAt: null,
  };
}

function step(over: Partial<ExitStep>): ExitStep {
  return {
    percents: [100],
    amount: "1",
    amountDecimal: "1",
    status: "quoted",
    quote: null,
    referenceUsd: "100",
    quotedUsd: "99",
    differenceUsd: "1",
    shortfallBps: "100",
    withinTolerance: true,
    error: null,
    ...over,
  };
}

describe("scanCandidates", () => {
  it("takes SOL above its reserve and every token but USDC, sized to what one swap can sell", () => {
    const positions = scanCandidates({
      lamports: BigInt(2_010_000_000),
      tokens: [
        { mint: USDC, decimals: 6, amount: "5000000", sendable: "5000000" },
        { mint: "VerifiedMint1", decimals: 6, amount: "3000000", sendable: "2000000" },
        { mint: "unverifiedMint", decimals: 9, amount: "7", sendable: "7" },
        { mint: "VauxOnly", decimals: 6, amount: "10", sendable: "0" },
      ],
      describe: named,
      balanceReadAt: "2026-12-08T12:00:00.000Z",
    });
    expect(positions.map((entry) => entry.mint)).toEqual([WSOL, "VerifiedMint1", "unverifiedMint"]);
    expect(positions[0]).toMatchObject({ native: true, symbol: "SOL", amount: "2000000000", amountDecimal: "2", reservedAmount: "10000000", heldAmount: "2010000000" });
    expect(positions[1]).toMatchObject({ amount: "2000000", amountDecimal: "2", heldAmount: "3000000", verified: true, symbol: "Veri" });
    /* Unverified: named by its address alone. */
    expect(positions[2]).toMatchObject({ symbol: null, name: null, verified: false, amountDecimal: "0.000000007" });
  });

  it("leaves SOL out when nothing is left above the reserve, and is empty for an empty wallet", () => {
    expect(scanCandidates({ lamports: BigInt(9_000_000), tokens: [], describe: named, balanceReadAt: "x" })).toEqual([]);
    expect(scanCandidates({ lamports: BigInt(0), tokens: [{ mint: USDC, decimals: 6, amount: "9", sendable: "9" }], describe: named, balanceReadAt: "x" })).toEqual([]);
  });
});

describe("pricing and picking", () => {
  it("prices SOL, then verified, then unverified tokens, by mint within each", () => {
    const ordered = pricingOrder([position("zzUnverified", "1", 6, false), position("Vb", "1"), position(WSOL, "1", 9), position("Va", "1"), position("aaUnverified", "1", 6, false)]);
    expect(ordered.map((entry) => entry.mint)).toEqual([WSOL, "Va", "Vb", "aaUnverified", "zzUnverified"]);
  });

  it("values a position exactly at CoinGecko's price", () => {
    expect(referenceValue(position("Va", "1500000", 6), "0.4")).toEqual(d("0.6"));
    expect(referenceValue(position("Va", "1500000", 6), null)).toBeNull();
  });

  it("quotes the largest values first, every priced holding before an unpriced one, and keeps the rest", () => {
    const ordered = ["V1", "V2", "V3", "V4", "V5", "V6", "u7"].map((mint) => position(mint, "1000000", 6, mint.startsWith("V")));
    const prices: Record<string, string | null> = { V1: "1", V2: "5", V3: null, V4: "3", V5: "2", V6: "0.5", u7: "9" };
    const { scanned, others } = pickScanned(ordered, (entry) => referenceValue(entry, prices[entry.mint] ?? null));
    expect(scanned.map((entry) => entry.mint)).toEqual(["u7", "V2", "V4", "V5", "V1"]);
    expect(scanned).toHaveLength(SCAN_LIMIT);
    expect(others).toEqual([
      { position: ordered[5], referenceUsd: "0.5" },
      { position: ordered[2], referenceUsd: null },
    ]);
  });
});

describe("scanState and ranking", () => {
  it("labels every outcome", () => {
    expect(scanState(step({}), "fresh")).toBe("measured");
    expect(scanState(step({}), "stale")).toBe("stale_reference");
    expect(scanState(step({ shortfallBps: null, referenceUsd: null }), "missing")).toBe("unpriced");
    expect(scanState(step({ status: "no_route" }), "fresh")).toBe("no_route");
    expect(scanState(step({ status: "rate_limited" }), "fresh")).toBe("unavailable");
    expect(scanState(step({ status: "error" }), "fresh")).toBe("unavailable");
  });

  it("puts the costliest exit first, a quote above its reference last among the measured, then each labelled state", () => {
    const row = (mint: string, state: ScanRow["state"], over: Partial<ExitStep> = {}): ScanRow => ({ position: position(mint, "1"), token: null, step: step(over), state });
    const ranked = rankRows([
      row("noRoute", "no_route", { status: "no_route", shortfallBps: null }),
      row("cheap", "measured", { shortfallBps: "12.5" }),
      row("above", "measured", { shortfallBps: "-4" }),
      row("down", "unavailable", { status: "error", shortfallBps: null }),
      row("unpricedSmall", "unpriced", { shortfallBps: null, quotedUsd: "5" }),
      row("costly", "measured", { shortfallBps: "250.25" }),
      row("old", "stale_reference", { shortfallBps: "80" }),
      row("unpricedBig", "unpriced", { shortfallBps: null, quotedUsd: "50" }),
    ]);
    expect(ranked.map((entry) => entry.position.mint)).toEqual(["costly", "old", "cheap", "above", "unpricedBig", "unpricedSmall", "noRoute", "down"]);
  });
});
