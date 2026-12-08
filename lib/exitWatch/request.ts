import { DEFAULT_TOLERANCE_BPS, parseTolerance } from "@/lib/exitWatch/engine";
import type { Dec } from "@/lib/exitWatch/decimal";
import { parseBuyInputs } from "@/lib/exitWatch/roundTrip";
import { sampleById } from "@/lib/exitWatch/samples";
import { isSolanaAddress } from "@/lib/solana/address";

/* ---------------------------------------------------------------------------
   What a check request may ask for. Pure.

   Exactly one of:

     { sample: "wif" }   a server-defined example, its quantity fixed here —
                         anyone may run it
     { mint: "<mint>" }  a holding of the signed-in wallet, by mint, or "SOL"
                         for native SOL — the quantity is read from the
                         wallet on the server, never taken from the request

   and optionally `toleranceBps` (0 to 10,000). Nothing else is read: there is
   no amount field, so a request cannot size a check beyond what is held.
--------------------------------------------------------------------------- */

export type CheckRequest =
  | { kind: "sample"; sampleId: string; tolerance: Dec }
  | { kind: "holding"; mint: string; tolerance: Dec };

export function parseCheckRequest(body: unknown): CheckRequest | { error: string; code: string } {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return { error: "Expected a JSON object.", code: "invalid_body" };
  const record = body as Record<string, unknown>;

  const tolerance = record.toleranceBps === undefined ? parseTolerance(DEFAULT_TOLERANCE_BPS) : parseTolerance(record.toleranceBps);
  if (tolerance === null) return { error: "The tolerance must be between 0 and 10,000 basis points, with at most four decimal places.", code: "invalid_tolerance" };

  const hasSample = record.sample !== undefined;
  const hasMint = record.mint !== undefined;
  if (hasSample === hasMint) return { error: "Ask for either a sample or a mint.", code: "invalid_body" };

  if (hasSample) {
    const id = typeof record.sample === "string" ? record.sample.trim() : "";
    if (sampleById(id) === null) return { error: "There is no sample by that name.", code: "unknown_sample" };
    return { kind: "sample", sampleId: id, tolerance };
  }

  const mint = typeof record.mint === "string" ? record.mint.trim() : "";
  if (mint.toUpperCase() === "SOL") return { kind: "holding", mint: "SOL", tolerance };
  if (!isSolanaAddress(mint)) return { error: "That is not a Solana token mint address.", code: "invalid_mint" };
  return { kind: "holding", mint, tolerance };
}

/* ---------------------------------------------------------------------------
   What a Size a buy request may ask for. Pure.

   Exactly one of:

     { sample: "wif" }                    a demo sample at its fixed USDC
                                          sizes (BUY_SAMPLE_INPUTS) — anyone
     { symbol: "JUP", inputsUsdc: [...] } a token on Elyra's swap allowlist
     { mint: "<mint>", inputsUsdc: [...] } any Solana mint ("SOL" for SOL)

   The last two need a session: arbitrary tokens at arbitrary sizes are a
   quoting service, so they are the signed-in person's, capped per account.
   A sample takes no sizes — its sizes are fixed on the server.
--------------------------------------------------------------------------- */

export type SizeRequest =
  | { kind: "sample"; sampleId: string; tolerance: Dec }
  | { kind: "symbol"; symbol: string; inputs: bigint[]; tolerance: Dec }
  | { kind: "mint"; mint: string; inputs: bigint[]; tolerance: Dec };

const SYMBOL = /^[A-Za-z0-9.$_-]{1,16}$/;

export function parseSizeRequest(body: unknown): SizeRequest | { error: string; code: string } {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return { error: "Expected a JSON object.", code: "invalid_body" };
  const record = body as Record<string, unknown>;

  const tolerance = record.toleranceBps === undefined ? parseTolerance(DEFAULT_TOLERANCE_BPS) : parseTolerance(record.toleranceBps);
  if (tolerance === null) return { error: "The tolerance must be between 0 and 10,000 basis points, with at most four decimal places.", code: "invalid_tolerance" };

  const named = (["sample", "symbol", "mint"] as const).filter((key) => record[key] !== undefined);
  if (named.length !== 1) return { error: "Ask for exactly one of a sample, a symbol or a mint.", code: "invalid_body" };

  if (named[0] === "sample") {
    if (record.inputsUsdc !== undefined) return { error: "A sample's sizes are fixed; send no amounts with it.", code: "invalid_body" };
    const id = typeof record.sample === "string" ? record.sample.trim() : "";
    if (sampleById(id) === null) return { error: "There is no sample by that name.", code: "unknown_sample" };
    return { kind: "sample", sampleId: id, tolerance };
  }

  const inputs = parseBuyInputs(record.inputsUsdc);
  if ("error" in inputs) return inputs;

  if (named[0] === "symbol") {
    const symbol = typeof record.symbol === "string" ? record.symbol.trim().toUpperCase() : "";
    if (!SYMBOL.test(symbol)) return { error: "That is not a token symbol.", code: "unknown_symbol" };
    return { kind: "symbol", symbol, inputs: inputs.amounts, tolerance };
  }

  const mint = typeof record.mint === "string" ? record.mint.trim() : "";
  if (mint.toUpperCase() === "SOL") return { kind: "symbol", symbol: "SOL", inputs: inputs.amounts, tolerance };
  if (!isSolanaAddress(mint)) return { error: "That is not a Solana token mint address.", code: "invalid_mint" };
  return { kind: "mint", mint, inputs: inputs.amounts, tolerance };
}
