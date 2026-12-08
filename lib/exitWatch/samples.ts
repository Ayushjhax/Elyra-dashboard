/* ---------------------------------------------------------------------------
   Exit Watch's public examples. Pure, so the page can list them.

   Anyone can run an exit check on these without signing in. The quantity is
   ILLUSTRATIVE — nobody's holding — and is always labelled as a sample; the
   prices, pools and quotes behind it are live. Tokens from Elyra's
   verified list (lib/trade.ts, held to it by engine.test.ts), chosen for
   different markets: WIF trades several times GOAT's daily volume, so the
   same check shows two different exit curves; NVDAX is Backed's NVIDIA
   xStock, a tokenized Nasdaq share, the deepest xStock on Solana when it
   was chosen (2026-12-08: about $3.9M of pool reserves, and JupiterZ's
   market makers paying within 0.1% per token for 50 tokens and for 5,000).
   It is checked the same way, against CoinGecko's on-chain price of the
   token, with the share behind it shown beside it (lib/exitWatch/shares.ts).

   The set is fixed and small on purpose: a public route that quoted any
   mint at any size would be a free quoting service run on Elyra's API keys.
--------------------------------------------------------------------------- */

export interface ExitSample {
  id: string;
  symbol: string;
  name: string;
  mint: string;
  /** Token units, as an exact decimal string — the mint's stored units. Illustrative. */
  quantity: string;
  /** For a tokenized share: the share behind it and the exchange that lists it. */
  share?: { ticker: string; exchange: string };
}

export const EXIT_SAMPLES: readonly ExitSample[] = [
  { id: "wif", symbol: "WIF", name: "dogwifhat", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", quantity: "400000" },
  { id: "goat", symbol: "GOAT", name: "Goatseus Maximus", mint: "CzLSujWBLFsSjncfkh59rUFqvafWcY5tzedWJSuypump", quantity: "2500000" },
  {
    id: "nvdax",
    symbol: "NVDAX",
    name: "NVIDIA xStock",
    mint: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh",
    quantity: "1000",
    share: { ticker: "NVDA", exchange: "Nasdaq" },
  },
];

export function sampleById(id: string): ExitSample | null {
  return EXIT_SAMPLES.find((sample) => sample.id === id) ?? null;
}

/**
 * Size a buy's demo: the USDC amounts every sample is sized at. Fixed here,
 * like the samples' quantities, so the public route quotes a known, bounded
 * set — three sizes, six quotes — and labelled on screen as sample sizes.
 * Spread across two orders of magnitude so the gap's growth with size shows.
 */
export const BUY_SAMPLE_INPUTS: readonly string[] = ["1000", "10000", "50000"];
