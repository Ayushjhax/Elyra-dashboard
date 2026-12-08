import { describe, expect, it } from "vitest";
import type { TokenQuote } from "@/lib/market/coingecko/parse";
import { chooseMark, freshAggregate } from "@/lib/solana/marks";

/* A Solana holding's mark, by mint: CoinGecko's aggregate while fresh, its
   on-chain pool price, Jupiter's as the last resort, a stale aggregate rather
   than nothing — each naming its source and time. */

const NOW = Date.parse("2026-12-08T14:06:00.000Z");
const FETCHED = "2026-12-08T14:06:00.000Z";
const MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const ago = (ms: number) => new Date(NOW - ms).toISOString();

const quote = (extra: Partial<TokenQuote> = {}): TokenQuote => ({
  address: MINT,
  priceUsd: 0.42,
  change24hPct: 1,
  observedAt: ago(30_000),
  observedBy: "provider",
  basis: "aggregate",
  ...extra,
});

describe("freshAggregate", () => {
  it("trusts CoinGecko's own time up to three minutes", () => {
    expect(freshAggregate(quote(), NOW)).toBe(true);
    expect(freshAggregate(quote({ observedAt: ago(4 * 60_000) }), NOW)).toBe(false);
    expect(freshAggregate(undefined, NOW)).toBe(false);
  });

  it("does not age a price timed by Elyra's fetch: it is as fresh as the read", () => {
    expect(freshAggregate(quote({ observedAt: ago(4 * 60_000), observedBy: "fetch" }), NOW)).toBe(true);
  });
});

describe("chooseMark", () => {
  it("marks from CoinGecko's aggregate first", () => {
    const at = ago(30_000);
    expect(chooseMark({ aggregate: quote({ observedAt: at }), onchain: quote({ priceUsd: 0.41, basis: "onchain" }), jupiter: 0.4, fetchedAt: FETCHED, now: NOW })).toEqual({
      price: 0.42,
      source: "coingecko",
      at,
    });
  });

  it("uses CoinGecko's on-chain price when the aggregate is stale or missing", () => {
    const onchain = quote({ priceUsd: 0.41, basis: "onchain", observedAt: ago(5_000) });
    expect(chooseMark({ aggregate: quote({ observedAt: ago(10 * 60_000) }), onchain, jupiter: 0.4, fetchedAt: FETCHED, now: NOW })).toMatchObject({ price: 0.41, source: "coingecko" });
    expect(chooseMark({ aggregate: undefined, onchain, jupiter: 0.4, fetchedAt: FETCHED, now: NOW })).toMatchObject({ price: 0.41, source: "coingecko" });
  });

  it("falls back to Jupiter, named as Jupiter's, with the fetch time", () => {
    expect(chooseMark({ aggregate: undefined, onchain: undefined, jupiter: 0.4, fetchedAt: FETCHED, now: NOW })).toEqual({ price: 0.4, source: "jupiter", at: FETCHED });
  });

  it("prefers Jupiter to a stale aggregate, and a stale aggregate to nothing", () => {
    const stale = quote({ observedAt: ago(10 * 60_000) });
    expect(chooseMark({ aggregate: stale, onchain: undefined, jupiter: 0.4, fetchedAt: FETCHED, now: NOW })?.source).toBe("jupiter");
    expect(chooseMark({ aggregate: stale, onchain: undefined, jupiter: null, fetchedAt: FETCHED, now: NOW })).toEqual({ price: 0.42, source: "coingecko", at: stale.observedAt });
  });

  it("returns no mark rather than a zero", () => {
    expect(chooseMark({ aggregate: undefined, onchain: undefined, jupiter: 0, fetchedAt: FETCHED, now: NOW })).toBeNull();
    expect(chooseMark({ aggregate: undefined, onchain: undefined, jupiter: Number.NaN, fetchedAt: FETCHED, now: NOW })).toBeNull();
  });
});
