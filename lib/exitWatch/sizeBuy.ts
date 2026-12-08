import "server-only";

import { toDecimalString, type Dec } from "@/lib/exitWatch/decimal";
import {
  bounded,
  describeToken,
  liveDeps,
  mintDecimals,
  outcomeOf,
  QUOTE_CONCURRENCY,
  readReference,
  referenceSource,
  shareTickerOf,
  USDC_MINT,
  WSOL_MINT,
  type CheckDeps,
} from "@/lib/exitWatch/check";
import { markBelowMinimum, roundTripRow, roundTripStatus } from "@/lib/exitWatch/roundTrip";
import type { ExitSample } from "@/lib/exitWatch/samples";
import type { RoundTripEstimate } from "@/lib/exitWatch/types";
import { mintFor } from "@/lib/trade";

/* ---------------------------------------------------------------------------
   Size a buy, end to end — the reads behind lib/exitWatch/roundTrip.ts.

     token      a demo sample, a symbol on Elyra's swap allowlist, or any
                mint; its decimals read from the mint account, which is also
                what proves an address is a token mint
     quotes     for each USDC input, Jupiter's quote-only order USDC → token,
                then token → USDC for exactly the base units the first
                returned — the same provider, transport and retry as the
                exit curve, asked in the same two lanes
     reference  CoinGecko's prices for the token and USDC, read once, for the
                split of the gap between the legs; the gap itself is USDC
                against USDC and stands without them

   The legs of one row run in order (the second needs the first's output);
   rows run two at a time. A failed row is recorded as failed and the others
   stand. Nothing is cached, signed, built or stored.
--------------------------------------------------------------------------- */

export type BuyToken = RoundTripEstimate["token"];

export type BuyChoice = { kind: "sample"; sample: ExitSample } | { kind: "symbol"; symbol: string } | { kind: "mint"; mint: string };

export type BuyTokenError = { code: "unknown_symbol" | "already_usdc"; message: string };

export interface BuyTokenDeps {
  decimals: (mint: string) => Promise<number>;
  describe: typeof describeToken;
}

const liveTokenDeps: BuyTokenDeps = { decimals: mintDecimals, describe: describeToken };

/** The token a buy is sized for: named as Exit Watch names any token, its decimals from the chain. */
export async function resolveBuyToken(choice: BuyChoice, deps: BuyTokenDeps = liveTokenDeps): Promise<BuyToken | BuyTokenError> {
  if (choice.kind === "sample") {
    const { sample } = choice;
    return {
      mint: sample.mint,
      native: false,
      symbol: sample.symbol,
      name: sample.name,
      verified: true,
      ...shareTickerOf(sample.mint),
      decimals: await deps.decimals(sample.mint),
      sampleId: sample.id,
      illustrative: true,
    };
  }

  let mint: string;
  if (choice.kind === "symbol") {
    const resolved = mintFor(choice.symbol);
    if (resolved === null) return { code: "unknown_symbol", message: "That symbol is not on Elyra's verified list. Paste its mint address instead." };
    mint = resolved;
  } else {
    mint = choice.mint;
  }
  if (mint === USDC_MINT) return { code: "already_usdc", message: "A buy is sized in USDC, so it cannot buy USDC." };

  if (mint === WSOL_MINT) {
    return { mint, native: true, symbol: "SOL", name: "Solana", verified: true, decimals: 9, sampleId: null, illustrative: false };
  }
  const decimals = await deps.decimals(mint);
  const named = await deps.describe(mint);
  return { mint, native: false, ...named, decimals, sampleId: null, illustrative: false };
}

/** Each input's two legs, CoinGecko's prices for the split, and the verdict at `tolerance` basis points. */
export async function runRoundTrip(
  token: BuyToken,
  inputs: readonly bigint[],
  tolerance: Dec,
  usdcDecimals: number,
  deps: CheckDeps = liveDeps,
): Promise<RoundTripEstimate> {
  const [reference, legs] = await Promise.all([
    readReference(token.mint, deps),
    bounded(inputs, QUOTE_CONCURRENCY, async (amount) => {
      const buy = outcomeOf(await deps.quote({ inputMint: USDC_MINT, outputMint: token.mint, amount: amount.toString() }));
      /* The sale is for exactly what the buy returned, to the base unit — never a re-derived or rounded size. */
      const sell = buy.kind === "quoted" ? outcomeOf(await deps.quote({ inputMint: token.mint, outputMint: USDC_MINT, amount: buy.outAmount.toString() })) : null;
      return { amount, buy, sell };
    }),
  ]);

  const rows = markBelowMinimum(
    legs.map(({ amount, buy, sell }) =>
      roundTripRow({
        amount,
        tokenMint: token.mint,
        usdcMint: USDC_MINT,
        tokenDecimals: token.decimals,
        usdcDecimals,
        buy,
        sell,
        reference: reference.input,
        tolerance,
      }),
    ),
  );

  return {
    kind: "round_trip",
    estimate: "indicative",
    legs: 2,
    status: roundTripStatus(rows),
    checkedAt: new Date(deps.now()).toISOString(),
    token,
    input: { mint: USDC_MINT, symbol: "USDC", decimals: usdcDecimals },
    tolerance: { bps: toDecimalString(tolerance) },
    reference: reference.reference,
    rows,
    networkFeesIncluded: false,
    sources: {
      reference: referenceSource(deps, token.mint),
      quotes: {
        provider: "jupiter",
        name: "Jupiter",
        url: "https://jup.ag",
        detail: "Swap API v2 order, quote only: two per size, the sale for the purchase's exact output; no wallet named, nothing signable",
      },
    },
  };
}
