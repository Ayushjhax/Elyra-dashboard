import { describe, expect, it } from "vitest";
import { COINGECKO_STALE_MS, isStale, sourceNames, sourceOf, staleAfterMs } from "@/lib/market/priceSource";

const NOW = Date.parse("2026-12-08T14:06:00.000Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe("staleness", () => {
  it("gives CoinGecko three minutes and every other source one", () => {
    expect(staleAfterMs("coingecko")).toBe(COINGECKO_STALE_MS);
    expect(COINGECKO_STALE_MS).toBe(180_000);
    expect(staleAfterMs("pyth")).toBe(60_000);
    expect(staleAfterMs(undefined)).toBe(60_000);
  });

  it("calls a price stale only past its own source's limit", () => {
    expect(isStale("coingecko", ago(120_000), NOW)).toBe(false);
    expect(isStale("coingecko", ago(200_000), NOW)).toBe(true);
    expect(isStale("pyth", ago(30_000), NOW)).toBe(false);
    expect(isStale("pyth", ago(90_000), NOW)).toBe(true);
    expect(isStale("yahoo", ago(90_000), NOW)).toBe(true);
  });

  it("calls a price with no readable time stale", () => {
    expect(isStale("coingecko", "", NOW)).toBe(true);
  });
});

describe("attribution", () => {
  it("reads a row without a source as Pyth's, as rows were before sources were named", () => {
    expect(sourceOf({})).toBe("pyth");
    expect(sourceOf({ source: "coingecko" })).toBe("coingecko");
  });

  it("names each source once, CoinGecko first", () => {
    expect(sourceNames([{ source: "yahoo" }, {}, { source: "coingecko" }, { source: "coingecko" }, { source: "binance" }])).toEqual([
      "CoinGecko",
      "Pyth",
      "Yahoo Finance",
      "Binance",
    ]);
    expect(sourceNames([])).toEqual([]);
  });
});
