import { compare, fromBase, mul, parseDec, toDecimalString, type Dec } from "@/lib/exitWatch/decimal";
import { solExitAmount } from "@/lib/exitWatch/engine";
import type { ExitPosition, ExitStep, ReferenceStatus, ScanRow, ScanState } from "@/lib/exitWatch/types";

/* ---------------------------------------------------------------------------
   The wallet scan's rules. Pure — lib/exitWatch/check.ts reads the wallet,
   CoinGecko and Jupiter, and these decide which holdings a scan quotes and
   in what order the answers are shown.

     eligible   a Solana holding of this wallet that one swap can sell into
                USDC: native SOL above its fee reserve, and any token but
                USDC with a balance in its associated account. Unverified
                tokens included, named by address.
     priced     at most SCAN_PRICE_LIMIT of them, SOL and verified tokens
                first — one batched CoinGecko read, with USDC beside them
     quoted     the SCAN_LIMIT largest by CoinGecko value (unpriced ones only
                after every priced one), each for its full exit, no more
     ranked     worst shortfall first, then the labelled states
--------------------------------------------------------------------------- */

/** Holdings one scan quotes — one Jupiter question each. */
export const SCAN_LIMIT = 5;
/** Holdings one scan prices: one on-chain CoinGecko request holds thirty addresses, and USDC takes one. */
export const SCAN_PRICE_LIMIT = 29;

export interface Described {
  symbol: string | null;
  name: string | null;
  verified: boolean;
  /** The share behind a verified tokenized share (NVDA for NVDAX), for its company mark. */
  shareTicker?: string;
}

export interface RawHolding {
  mint: string;
  decimals: number;
  amount: string;
  sendable: string;
}

const WSOL_MINT = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

/** The wallet's eligible holdings, as positions sized to what one swap can sell. */
export function scanCandidates(input: {
  lamports: bigint | null;
  tokens: readonly RawHolding[];
  describe: (mint: string) => Described;
  balanceReadAt: string;
}): ExitPosition[] {
  const positions: ExitPosition[] = [];
  if (input.lamports !== null) {
    const amount = solExitAmount(input.lamports);
    if (amount > BigInt(0)) {
      positions.push({
        kind: "holding",
        sampleId: null,
        mint: WSOL_MINT,
        native: true,
        symbol: "SOL",
        name: "Solana",
        verified: true,
        decimals: 9,
        amount: amount.toString(),
        amountDecimal: toDecimalString(fromBase(amount, 9)),
        heldAmount: input.lamports.toString(),
        reservedAmount: (input.lamports - amount).toString(),
        illustrative: false,
        balanceReadAt: input.balanceReadAt,
      });
    }
  }
  for (const token of input.tokens) {
    if (token.mint === USDC_MINT) continue;
    const sendable = BigInt(token.sendable);
    if (sendable <= BigInt(0)) continue;
    positions.push({
      kind: "holding",
      sampleId: null,
      mint: token.mint,
      native: false,
      ...input.describe(token.mint),
      decimals: token.decimals,
      amount: sendable.toString(),
      amountDecimal: toDecimalString(fromBase(sendable, token.decimals)),
      heldAmount: token.amount !== token.sendable ? token.amount : null,
      reservedAmount: null,
      illustrative: false,
      balanceReadAt: input.balanceReadAt,
    });
  }
  return positions;
}

/** SOL, then verified tokens, then unverified ones; within each, by mint, so a run is repeatable. */
export function pricingOrder(positions: readonly ExitPosition[]): ExitPosition[] {
  const rank = (position: ExitPosition) => (position.native ? 0 : position.verified ? 1 : 2);
  return [...positions].sort((a, b) => rank(a) - rank(b) || (a.mint < b.mint ? -1 : a.mint > b.mint ? 1 : 0));
}

/** A position's value at CoinGecko's price: units × token/USD. */
export function referenceValue(position: ExitPosition, priceUsd: string | null): Dec | null {
  if (priceUsd === null) return null;
  const price = parseDec(priceUsd);
  return price === null ? null : mul(fromBase(BigInt(position.amount), position.decimals), price);
}

/**
 * Which positions this run quotes, and which it leaves for later: largest
 * CoinGecko value first, every priced one before any unpriced one, and the
 * pricing order breaking ties.
 */
export function pickScanned(
  ordered: readonly ExitPosition[],
  valueOf: (position: ExitPosition) => Dec | null,
  limit: number = SCAN_LIMIT,
): { scanned: ExitPosition[]; others: { position: ExitPosition; referenceUsd: string | null }[] } {
  const valued = ordered.map((position, index) => ({ position, index, value: valueOf(position) }));
  valued.sort((a, b) => {
    if (a.value !== null && b.value !== null) return compare(b.value, a.value) || a.index - b.index;
    if (a.value !== null) return -1;
    if (b.value !== null) return 1;
    return a.index - b.index;
  });
  return {
    scanned: valued.slice(0, limit).map((entry) => entry.position),
    others: valued.slice(limit).map((entry) => ({ position: entry.position, referenceUsd: entry.value === null ? null : toDecimalString(entry.value) })),
  };
}

/** What one full-exit step, with the reference behind it, says about the holding. */
export function scanState(step: ExitStep, reference: ReferenceStatus): ScanState {
  if (step.status === "no_route" || step.status === "below_minimum") return "no_route";
  if (step.status !== "quoted") return "unavailable";
  if (step.shortfallBps === null) return "unpriced";
  return reference === "fresh" ? "measured" : "stale_reference";
}

const STATE_ORDER: Record<ScanState, number> = { measured: 0, stale_reference: 0, unpriced: 1, no_route: 2, unavailable: 3 };

/** Worst exit first — the holding that costs most to leave leads — then each labelled state in turn. */
export function rankRows(rows: readonly ScanRow[]): ScanRow[] {
  const shortfall = (row: ScanRow) => (row.step.shortfallBps === null ? null : parseDec(row.step.shortfallBps));
  const quoted = (row: ScanRow) => (row.step.quotedUsd === null ? null : parseDec(row.step.quotedUsd));
  return [...rows].sort((a, b) => {
    const order = STATE_ORDER[a.state] - STATE_ORDER[b.state];
    if (order !== 0) return order;
    const [x, y] = a.state === "unpriced" ? [quoted(a), quoted(b)] : [shortfall(a), shortfall(b)];
    if (x !== null && y !== null) return compare(y, x);
    return 0;
  });
}
