import type { TokenQuote } from "@/lib/market/coingecko/parse";
import { COINGECKO_STALE_MS } from "@/lib/market/priceSource";
import type { MarkSource } from "@/lib/market/pyth/types";

/* ---------------------------------------------------------------------------
   Which source marks a Solana token held in a wallet. Pure.

   Matched by mint, never by ticker — a ticker anyone can claim, a mint
   only its issuer holds. In order:

     1. CoinGecko's price for the mint, aggregated across every venue it
        tracks — for a token CoinGecko lists as a coin — while fresh.
     2. CoinGecko's on-chain price for the mint, from its best DEX pool
        (GeckoTerminal) — for a token that trades only on-chain.
     3. Jupiter's price, the last resort while CoinGecko cannot answer
        (a rate limit, an outage), named as Jupiter's.

   Pyth has no price by mint: it prices an asset, not the token a given mint
   is, and a bridged or wrapped mint can trade away from the asset. So it
   does not mark a token; SOL itself is priced by the price of record.
--------------------------------------------------------------------------- */

export interface Mark {
  price: number;
  source: MarkSource;
  /** When the source observed it, else when Elyra fetched it. */
  at: string;
}

/** True for CoinGecko's aggregate price, unless its own timestamp says it is stale. Not a type guard: a stale quote is still a quote. */
export function freshAggregate(quote: TokenQuote | undefined, now: number): boolean {
  return quote !== undefined && !(quote.observedBy === "provider" && now - Date.parse(quote.observedAt) > COINGECKO_STALE_MS);
}

export function chooseMark(input: {
  aggregate: TokenQuote | undefined;
  onchain: TokenQuote | undefined;
  jupiter: number | null | undefined;
  fetchedAt: string;
  now: number;
}): Mark | null {
  const { aggregate, onchain } = input;
  if (aggregate !== undefined && freshAggregate(aggregate, input.now)) {
    return { price: aggregate.priceUsd, source: "coingecko", at: aggregate.observedAt };
  }
  if (onchain !== undefined) return { price: onchain.priceUsd, source: "coingecko", at: onchain.observedAt };
  if (typeof input.jupiter === "number" && Number.isFinite(input.jupiter) && input.jupiter > 0) {
    return { price: input.jupiter, source: "jupiter", at: input.fetchedAt };
  }
  /* A stale aggregate is still CoinGecko's last word, with its own time on it. */
  if (aggregate !== undefined) return { price: aggregate.priceUsd, source: "coingecko", at: aggregate.observedAt };
  return null;
}
