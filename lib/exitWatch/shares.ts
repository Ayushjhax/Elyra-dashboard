import { tickerOf } from "@/lib/equities/catalogue";
import { mul, parseDec, toDecimalString } from "@/lib/exitWatch/decimal";

/* ---------------------------------------------------------------------------
   Tokenized shares in an exit check. Pure.

   A tokenized share on Elyra's verified list (lib/trade.ts: Backed's
   xStocks, Ondo's tokens) is checked like any other Solana token: Jupiter's
   quotes for the position's base units, against CoinGecko's price for the
   token. Three things differ, and this module holds them.

   ── The benchmark is the token's on-chain price ───────────────────────

   A wallet sells such a token on Solana. CoinGecko's aggregate for it also
   blends the venues that list the same token off-chain, where no Solana
   wallet sells. On 2026-12-08 NVDAx's aggregate sat 28 bps above its
   on-chain price, which would have read as 28 bps of exit cost that no
   Solana sale pays. So a tokenized share is judged against CoinGecko's
   on-chain price first, and the aggregate only stands in when that is
   missing or stale (`benchmarkFor`).

   ── One token is not one share ────────────────────────────────────────

   These mints are Token-2022 with the scaled UI amount extension: the
   issuer sets a multiplier, raised as dividends are reinvested, and wallets
   that apply it show the stored amount times the multiplier. The stored
   amount is what Jupiter quotes and what CoinGecko's on-chain price is per.
   Checked live on 2026-12-08 across four xStocks: against the share price,
   the on-chain prices sat +34, +20, +58 and −18 bps apart unadjusted, and
   +6, −18, −15 and −18 bps apart once each mint's multiplier was applied.
   So the exit arithmetic stays in stored units, exactly as for any token.
   The multiplier only says how many shares the position stands for, read
   from the mint as the mint states it (`multiplierAt`).

   ── The share has its own price ──────────────────────────────────────

   The share's price (Pyth's US equity feed, or its stand-in) is a separate
   reference with its own source, time and market session. It is never the
   benchmark: the share trades on its exchange in its own hours, and the
   token's exit is what its own market pays.
--------------------------------------------------------------------------- */

export type ShareIssuer = "backed" | "ondo";

/** The share a verified tokenized security stands for, from its allowlist entry; null for anything else. */
export function tokenizedShareOf(asset: { symbol: string; issuer?: ShareIssuer } | null): { issuer: ShareIssuer; ticker: string } | null {
  if (asset === null || asset.issuer === undefined) return null;
  const ticker = tickerOf(asset.issuer, asset.symbol);
  return ticker === null ? null : { issuer: asset.issuer, ticker };
}

/** Which CoinGecko price benchmarks a token: the on-chain price first for a tokenized share, the aggregate first for everything else. */
export function benchmarkFor(tokenizedShare: boolean): "aggregate" | "onchain" {
  return tokenizedShare ? "onchain" : "aggregate";
}

/** Token-2022's scaled UI amount extension, as the RPC parses it. */
export interface ScaledUiAmount {
  multiplier: string;
  newMultiplier: string;
  /** Unix seconds; the new multiplier applies from this moment. */
  newMultiplierEffectiveTimestamp: number;
}

/** The extension's state from a mint's parsed extensions, or null when the mint has none (or it does not parse). */
export function scaledUiAmountOf(extensions: readonly { extension: string; state: Record<string, unknown> }[]): ScaledUiAmount | null {
  const state = extensions.find((entry) => entry.extension === "scaledUiAmountConfig")?.state;
  if (state === undefined) return null;
  const multiplier = decimalText(state.multiplier);
  const newMultiplier = decimalText(state.newMultiplier);
  const at = state.newMultiplierEffectiveTimestamp;
  if (multiplier === null || newMultiplier === null || typeof at !== "number" || !Number.isSafeInteger(at) || at < 0) return null;
  return { multiplier, newMultiplier, newMultiplierEffectiveTimestamp: at };
}

/** A positive decimal, as text, from a parsed field (a string, or a number spelled as one). */
function decimalText(value: unknown): string | null {
  const text = typeof value === "string" ? value : typeof value === "number" && Number.isFinite(value) ? String(value) : null;
  if (text === null) return null;
  const parsed = parseDec(text);
  return parsed !== null && parsed.n > BigInt(0) ? toDecimalString(parsed) : null;
}

/**
 * Shares per token at `nowMs`, by Token-2022's own rule: the new multiplier
 * once its effective time has come, the current one before. A mint without
 * the extension stands for one share per token. `next` is a change still to
 * come, so the page can say the figure is about to move.
 */
export function multiplierAt(
  config: ScaledUiAmount | null,
  nowMs: number,
): { multiplier: string; scaled: boolean; next: { multiplier: string; from: string } | null } {
  if (config === null) return { multiplier: "1", scaled: false, next: null };
  const nowSeconds = Math.floor(nowMs / 1000);
  const switched = nowSeconds >= config.newMultiplierEffectiveTimestamp;
  const multiplier = switched ? config.newMultiplier : config.multiplier;
  const next =
    !switched && config.newMultiplier !== config.multiplier
      ? { multiplier: config.newMultiplier, from: new Date(config.newMultiplierEffectiveTimestamp * 1000).toISOString() }
      : null;
  return { multiplier, scaled: true, next };
}

/** `amount` tokens times `perToken`, exactly: shares from tokens, or dollars from shares. Null if either does not parse. */
export function times(amount: string, perToken: string): string | null {
  const a = parseDec(amount);
  const b = parseDec(perToken);
  return a === null || b === null ? null : toDecimalString(mul(a, b));
}
