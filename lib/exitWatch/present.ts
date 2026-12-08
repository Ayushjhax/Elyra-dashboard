import { onSolanaWallet } from "@/lib/portfolio/chain";
import type { SpotHolding } from "@/lib/portfolio/types";
import { parseBuyInput } from "@/lib/exitWatch/roundTrip";
import type { ExitCheck, ExitPosition, ExitStep } from "@/lib/exitWatch/types";
import { isSolanaAddress } from "@/lib/solana/address";
import { fromBaseUnits } from "@/lib/solana/amount";

/* ---------------------------------------------------------------------------
   How Exit Watch's figures are put on screen. Pure, and client-safe.

   The server sends exact decimal strings; these round them only for the
   eye, never for a decision (the tolerance was decided on the server, on the
   unrounded fraction). A number is turned into a float here and nowhere
   upstream of here.
--------------------------------------------------------------------------- */

export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const WSOL_MINT = "So11111111111111111111111111111111111111112";

/** Tolerances offered beside the field, in basis points. */
export const TOLERANCE_PRESETS: readonly string[] = ["50", "100", "200"];

/** A decimal string as a float, for display only. */
export function toNumber(text: string | null): number | null {
  if (text === null) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** Basis points for the eye: two places under ten, one above, never "-0". */
export function formatBps(text: string): string {
  const value = Math.abs(Number(text));
  const places = value < 10 ? 2 : 1;
  const rounded = value.toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places });
  return rounded;
}

/** A tolerance as the person set it: "100", "12.5" — never padded to a shortfall's places. */
export function formatTolerance(text: string): string {
  const value = Number(text);
  return Number.isFinite(value) ? value.toLocaleString("en-US", { maximumFractionDigits: 4 }) : text;
}

/** Whether a shortfall is a quote above the reference — Jupiter offering more than CoinGecko's price. */
export function isAboveReference(step: Pick<ExitStep, "shortfallBps">): boolean {
  return step.shortfallBps !== null && Number(step.shortfallBps) < 0;
}

/** The same figure as a percentage, for a tooltip: 38.4 bps is 0.384%. */
export function bpsAsPercent(text: string): string {
  const value = Math.abs(Number(text)) / 100;
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: value < 0.1 ? 4 : 2 });
}

/**
 * A token amount for the eye, from its exact decimal string. Precision rises
 * for small amounts, never past the token's own decimals or eight places.
 */
export function formatTokenAmount(text: string, decimals: number): string {
  const value = Number(text);
  if (!Number.isFinite(value)) return text;
  const abs = Math.abs(value);
  const places = Math.min(decimals, abs === 0 ? 0 : abs >= 1000 ? 2 : abs >= 1 ? 4 : abs >= 0.0001 ? 6 : 8);
  return value.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: places });
}

/** The step the summary leads with: the full exit, or failing that the largest size Jupiter priced. */
export function headlineStep(steps: readonly ExitStep[]): ExitStep | null {
  const full = steps.find((step) => step.percents.includes(100)) ?? null;
  if (full !== null && full.status === "quoted") return full;
  const quoted = steps.filter((step) => step.status === "quoted");
  return quoted.at(-1) ?? full;
}

/** "10%" or "10% · 25%" — the shares one size stands for. */
export function sharesLabel(percents: readonly number[]): string {
  return percents.map((percent) => `${percent}%`).join(" · ");
}

/** A short form of a mint, for a token named by its address alone. */
export function shortMint(mint: string): string {
  return mint.length <= 12 ? mint : `${mint.slice(0, 4)}…${mint.slice(-4)}`;
}

/** What a position is called on screen: a verified symbol, or its mint shortened. */
export function positionLabel(position: Pick<ExitPosition, "symbol" | "mint" | "verified">): string {
  return position.verified && position.symbol !== null ? position.symbol : shortMint(position.mint);
}

/** How a selection is written in the URL: `?sample=wif` or `?mint=<mint>` ("SOL" for native SOL). */
export type Selection = { kind: "sample"; id: string } | { kind: "mint"; mint: string };

export function selectionFrom(params: { get: (name: string) => string | null }): Selection | null {
  const sample = params.get("sample");
  if (sample !== null && sample.trim() !== "") return { kind: "sample", id: sample.trim() };
  const mint = params.get("mint");
  if (mint !== null && mint.trim() !== "") return { kind: "mint", mint: mint.trim().toUpperCase() === "SOL" ? "SOL" : mint.trim() };
  return null;
}

/** The page for a selection. `run` asks the page to run the check at once — set only by an explicit click. */
export function exitWatchHref(selection: Selection | null, options: { run?: boolean } = {}): string {
  const query = new URLSearchParams();
  if (selection?.kind === "sample") query.set("sample", selection.id);
  if (selection?.kind === "mint") query.set("mint", selection.mint);
  if (options.run === true && selection !== null) query.set("run", "1");
  const text = query.toString();
  return text === "" ? "/exit-watch" : `/exit-watch?${text}`;
}

/** The request body a selection becomes. */
export function checkBody(selection: Selection, toleranceBps: string): { sample: string; toleranceBps: string } | { mint: string; toleranceBps: string } {
  return selection.kind === "sample" ? { sample: selection.id, toleranceBps } : { mint: selection.mint, toleranceBps };
}

/** A stable key for a selection, so a result is shown only under the selection it was run for. */
export function selectionKey(selection: Selection): string {
  return selection.kind === "sample" ? `sample:${selection.id}` : `mint:${selection.mint}`;
}

/** A position's own selection: native SOL by "SOL", a token by mint, a sample by id. */
export function selectionOf(position: Pick<ExitPosition, "kind" | "sampleId" | "native" | "mint">): Selection {
  if (position.kind === "sample" && position.sampleId !== null) return { kind: "sample", id: position.sampleId };
  return { kind: "mint", mint: position.native ? "SOL" : position.mint };
}

/**
 * Which Portfolio holdings get an Exit check: what this account's Solana
 * wallet holds and could sell into USDC — native SOL, or any token but USDC.
 * Unverified tokens included; Exit Watch names them by address. Null when
 * the holding is not eligible.
 */
export function exitSelectionFor(holding: Pick<SpotHolding, "venue" | "chain" | "address" | "symbol" | "quantity">): Selection | null {
  if (!onSolanaWallet(holding) || !(holding.quantity > 0)) return null;
  if (holding.address === null) return holding.symbol === "SOL" ? { kind: "mint", mint: "SOL" } : null;
  if (holding.address === USDC_MINT) return null;
  return { kind: "mint", mint: holding.address === WSOL_MINT ? "SOL" : holding.address };
}

/** How old a check's quotes are, for the "re-run" nudge. */
export function oldestQuote(check: Pick<ExitCheck, "steps">): string | null {
  const times = check.steps.flatMap((step) => (step.quote === null ? [] : [step.quote.quotedAt])).sort();
  return times[0] ?? null;
}

/* ---------------------------------------------------------------------------
   Size a buy's form, as the page holds it.

   `?tab=buy&buySample=wif` or `?tab=buy&buyToken=<mint|SOL|SYMBOL>` only
   fills the form on arrival — nothing runs until the person presses the
   button, so a shared link or a reload never spends quotes. The tolerance
   travels with the request but is not part of what was quoted: changing it
   re-judges the same quotes on the page (`gapWithin`), so it is left out of
   `quotedKey`.
--------------------------------------------------------------------------- */

/** The picker's "paste a mint" choice. */
export const OTHER_TOKEN = "__other";

export interface BuyDraft {
  /** Null until the person picks one or a link names one: the page then follows sign-in — any token signed in, the samples signed out. */
  mode: "sample" | "token" | null;
  sampleId: string;
  /** A symbol from the swap allowlist, "SOL", or OTHER_TOKEN. */
  token: string;
  /** The pasted mint, when `token` is OTHER_TOKEN. */
  mint: string;
  /** Three USDC fields as typed; blanks are skipped. */
  inputs: [string, string, string];
  tolerance: string;
}

export const DEFAULT_BUY_INPUTS: [string, string, string] = ["100", "1000", "10000"];

export function initialBuyDraft(sampleId: string, tolerance: string): BuyDraft {
  return { mode: null, sampleId, token: "SOL", mint: "", inputs: [...DEFAULT_BUY_INPUTS], tolerance };
}

/** The mode a draft is shown in. */
export function buyMode(draft: BuyDraft, signedIn: boolean): "sample" | "token" {
  return draft.mode ?? (signedIn ? "token" : "sample");
}

/** The form an arrival link fills, or null when the address names no buy. */
export function buyDraftFrom(params: { get: (name: string) => string | null }, base: BuyDraft): BuyDraft | null {
  const sample = params.get("buySample")?.trim() ?? "";
  if (sample !== "") return { ...base, mode: "sample", sampleId: sample };
  const token = params.get("buyToken")?.trim() ?? "";
  if (token === "") return null;
  if (token.toUpperCase() === "SOL") return { ...base, mode: "token", token: "SOL", mint: "" };
  if (isSolanaAddress(token)) return { ...base, mode: "token", token: OTHER_TOKEN, mint: token };
  return { ...base, mode: "token", token: token.toUpperCase(), mint: "" };
}

/** The Size a buy page for a position: its sample, or the token by mint ("SOL" for native SOL). */
export function sizeBuyHref(selection: Selection): string {
  const query = new URLSearchParams({ tab: "buy" });
  if (selection.kind === "sample") query.set("buySample", selection.id);
  else query.set("buyToken", selection.mint);
  return `/exit-watch?${query.toString()}`;
}

export type BuyBody =
  | { sample: string; toleranceBps: string }
  | { symbol: string; inputsUsdc: string[]; toleranceBps: string }
  | { mint: string; inputsUsdc: string[]; toleranceBps: string };

export type BuyDraftProblem = "no_inputs" | "bad_input" | "bad_mint" | "no_token";

/** The request a draft becomes, or why it cannot be sent yet. Inputs are sent as typed, commas dropped; the server holds them to their bounds again. */
export function buyBody(draft: BuyDraft & { mode: "sample" | "token" }): { body: BuyBody } | { problem: BuyDraftProblem } {
  const toleranceBps = draft.tolerance.trim();
  if (draft.mode === "sample") return { body: { sample: draft.sampleId, toleranceBps } };
  const typed = draft.inputs.map((value) => value.trim().replace(/,/g, "")).filter((value) => value !== "");
  if (typed.length === 0) return { problem: "no_inputs" };
  if (typed.some((value) => "problem" in parseBuyInput(value))) return { problem: "bad_input" };
  if (draft.token === OTHER_TOKEN) {
    const mint = draft.mint.trim();
    if (!isSolanaAddress(mint)) return { problem: "bad_mint" };
    return { body: { mint, inputsUsdc: typed, toleranceBps } };
  }
  if (draft.token.trim() === "") return { problem: "no_token" };
  return { body: { symbol: draft.token, inputsUsdc: typed, toleranceBps } };
}

/** What a body asks Jupiter to quote — the tolerance left out, since it re-judges without re-quoting. */
export function quotedKey(body: BuyBody): string {
  if ("sample" in body) return `sample:${body.sample}`;
  /* The sizes as the server will quote them: exact base units, repeats collapsed, ascending. */
  const sizes = [...new Set(body.inputsUsdc.flatMap((value) => {
    const parsed = parseBuyInput(value);
    return "amount" in parsed ? [parsed.amount] : [];
  }))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const token = "symbol" in body ? `symbol:${body.symbol}` : `mint:${body.mint}`;
  return `${token}@${sizes.join(",")}`;
}

/** An exact decimal string with its whole part grouped — "8111.498557" as "8,111.498557" — never rounded. */
export function groupDigits(text: string): string {
  const match = /^(-?)(\d+)(\.\d+)?$/.exec(text);
  if (match === null) return text;
  const [, sign, whole, fraction] = match;
  return `${sign === "-" ? "−" : ""}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${fraction ?? ""}`;
}

/** A USDC amount for the eye: cents from a dollar up, more places below so a small gap never reads as 0.00. */
export function formatUsdcAmount(text: string): string {
  const value = Number(text);
  if (!Number.isFinite(value)) return text;
  const abs = Math.abs(value);
  const places = abs >= 1 || abs === 0 ? 2 : abs >= 0.01 ? 4 : 6;
  const shown = abs.toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places });
  return value < 0 ? `−${shown}` : shown;
}

/** Lamports as SOL, exactly, for a network fee Jupiter stated. */
export function lamportsAsSol(lamports: string): string | null {
  return /^\d+$/.test(lamports) ? fromBaseUnits(BigInt(lamports), 9) : null;
}

/* ---------------------------------------------------------------------------
   Pool evidence and history
--------------------------------------------------------------------------- */

/** What a pool's token is called: the position itself, SOL, USDC, or its address shortened. */
export function tokenLabelFor(address: string | null, position: Pick<ExitPosition, "symbol" | "mint" | "verified">): string {
  if (address === null) return "—";
  if (address === position.mint) return positionLabel(position);
  if (address === WSOL_MINT) return "SOL";
  if (address === USDC_MINT) return "USDC";
  return shortMint(address);
}

/** A signed USDC change for the eye, to the output's base unit: "+0.000001", "-12.50", "0". */
export function formatSignedUnits(text: string, decimals: number): string {
  const negative = text.startsWith("-");
  const magnitude = negative ? text.slice(1) : text;
  const [whole = "0", fraction = ""] = magnitude.split(".");
  const grouped = groupDigits(whole);
  const padded = fraction.padEnd(Math.min(2, decimals), "0");
  const body = padded.length > 0 ? `${grouped}.${padded}` : grouped;
  if (/^0(\.0*)?$/.test(magnitude)) return body;
  return `${negative ? "-" : "+"}${body}`;
}

/** A signed basis-point change for the eye: "+19.99", "-3.2", "0.00". */
export function formatSignedBps(text: string): string {
  const value = Number(text);
  if (!Number.isFinite(value)) return text;
  const body = formatBps(text);
  if (value === 0 || Number(body.replace(/,/g, "")) === 0) return body;
  return `${value > 0 ? "+" : "-"}${body}`;
}
