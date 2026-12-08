import { fromBase, parseDec, ratio, ratioToString, scaleRatio, toDecimalString, type Dec, type Ratio } from "@/lib/exitWatch/decimal";
import { USDC_MINT, WSOL_MINT } from "@/lib/exitWatch/present";
import { exactAmount, type SaleReference } from "@/lib/exitWatch/sale";
import type { NetworkFees } from "@/lib/exitWatch/types";

/* ---------------------------------------------------------------------------
   Exit Watch execution receipts: what a sale did on-chain. Pure.

   A receipt is for one order (exit_watch_orders, 0040) and its signature,
   recorded by /api/swap/submit before the bytes were sent. The chain is the
   only witness: lib/exitWatch/receiptServer.ts reads the node's record of
   that signature and reduces it to `TransactionFacts`; `judge` decides what
   it proves; `receiptFigures` sets the three numbers side by side.

   ── What "verified" means ─────────────────────────────────────────────

   1. The landed transaction is the order Elyra built: its first signature
      is the order's, and its message hashes to the order's
      `transaction_digest`. A signature pasted from somewhere else, or a
      transaction the person re-signed differently, stops here.
   2. The order's wallet signed it and paid its fee.
   3. It succeeded.
   4. It took exactly the order's input from the wallet — the token's
      balance change for an SPL token; for native SOL, the wallet's lamports
      once the fee and its token-account deposits are set aside, and any
      other SOL it sent (a tip) told apart by the transaction's own
      transfers.
   5. It paid canonical USDC to the wallet.
   6. Nothing else of the wallet's moved.

   Anything outside that is not stretched to fit. Exactly-input Solana sales
   into USDC are the only shape this states; a transaction that is the order
   but moved more than that is `unsupported`, with its movements listed.

   ── Three figures, one unit ───────────────────────────────────────────

   All in USDC, for the same input amount — the order's, which a verified
   receipt holds equal to what left the wallet:
   - the CoinGecko benchmark when the order was reviewed: the input at
     CoinGecko's token price, divided by CoinGecko's USDC price read at the
     same moment (the check's own rule: reference and proceeds in one
     currency);
   - the final executable quote: what Jupiter's wallet order said it would
     pay (its fee already inside);
   - the net USDC received: the wallet's USDC balance change, from the chain.
   The network fee is SOL the wallet paid on the side. It is shown apart and
   never taken from the USDC, which already is the net that arrived.
--------------------------------------------------------------------------- */

/** Past this long after it was sent with nothing on-chain, its blockhash cannot be valid any longer: it did not land. */
export const NOT_LANDED_AFTER_MS = 5 * 60_000;

export type ReceiptStatus = "pending" | "verified" | "failed" | "rejected" | "unsupported";
export type SettledStatus = Exclude<ReceiptStatus, "pending">;

/** Why a receipt is pending, failed, rejected or unsupported. */
export type ReceiptCode =
  /* pending */
  | "not_seen"
  | "seen"
  | "unavailable"
  | "unconfigured"
  /* failed */
  | "onchain_error"
  | "not_landed"
  /* rejected */
  | "other_transaction"
  | "other_signer"
  | "wrong_input"
  | "size_mismatch"
  | "no_usdc_credit"
  /* unsupported */
  | "extra_movements"
  | "sol_unaccounted"
  | "no_record";

export const SETTLED_CODES: Record<Exclude<SettledStatus, "verified">, readonly ReceiptCode[]> = {
  failed: ["onchain_error", "not_landed"],
  rejected: ["other_transaction", "other_signer", "wrong_input", "size_mismatch", "no_usdc_credit"],
  unsupported: ["extra_movements", "sol_unaccounted", "no_record"],
};

/** One net change of one of the wallet's tokens, signed base units. */
export interface TokenMovement {
  mint: string;
  decimals: number;
  delta: string;
}

/** What the node's record of a signature says, reduced to what a receipt needs. */
export interface TransactionFacts {
  /** A legacy or version-0 transaction the server could read; a later version never is one Elyra built. */
  decodable: boolean;
  /** Whether the node returned an execution record (outcome, fee, balances). */
  recorded: boolean;
  /** The transaction's first signature — its id — read from its own bytes. */
  firstSignature: string | null;
  /** SHA-256 of its message, hex. */
  digest: string | null;
  feePayer: string | null;
  signers: string[];
  /** The node's error, or null when it succeeded. */
  err: unknown;
  slot: number;
  blockTime: string | null;
  feeLamports: string;
  /** Every net token change of the wallet's own accounts. */
  walletChanges: TokenMovement[];
  /** The wallet account's lamport change, fee included; null when it cannot be read exactly. */
  walletLamports: string | null;
  /** What the wallet's token accounts took in rent (+) or gave back (−), lamports, wrapped SOL aside. */
  rentLamports: string;
  /** The wallet's System Program transfers: into an account the transaction wraps as SOL, and to anywhere else. Null when unread. */
  solFlows: { wrapped: string; other: string } | null;
}

/** The order as recorded, as far as a receipt holds the chain to it. */
export interface OrderTerms {
  owner: string;
  signature: string;
  transactionDigest: string;
  inputMint: string;
  native: boolean;
  inAmount: string;
  outputMint: string;
}

export interface Verdict {
  status: SettledStatus;
  code: ReceiptCode | null;
  /** What left the wallet of the order's input, base units (null when nothing did). */
  inputDebit: string | null;
  /** The USDC that arrived, base units. */
  outputCredit: string | null;
  /** SOL the wallet paid beyond the fee and token-account deposits (a tip, say), signed lamports; null when unknown. */
  otherSolLamports: string | null;
}

const ZERO = BigInt(0);

function deltaOf(changes: readonly TokenMovement[], mint: string): bigint {
  const found = changes.find((change) => change.mint === mint);
  return found === undefined ? ZERO : BigInt(found.delta);
}

function settle(status: SettledStatus, code: ReceiptCode | null, extra: Partial<Verdict> = {}): Verdict {
  return { status, code, inputDebit: null, outputCredit: null, otherSolLamports: null, ...extra };
}

/** What the chain's record proves about this order, in the order above. */
export function judge(order: OrderTerms, facts: TransactionFacts): Verdict {
  if (!facts.decodable || facts.firstSignature !== order.signature || facts.digest !== order.transactionDigest) {
    return settle("rejected", "other_transaction");
  }
  if (facts.feePayer !== order.owner || !facts.signers.includes(order.owner)) return settle("rejected", "other_signer");
  if (!facts.recorded) return settle("unsupported", "no_record");
  if (facts.err !== null && facts.err !== undefined) return settle("failed", "onchain_error");

  const fee = BigInt(facts.feeLamports);
  const rent = BigInt(facts.rentLamports);
  const wrapped = deltaOf(facts.walletChanges, WSOL_MINT);
  const expected = BigInt(order.inAmount);

  /* The input. Native SOL leaves as lamports (Jupiter wraps and unwraps it
     inside the transaction), so it is the wallet's lamport change with the
     fee and the token-account deposits set aside; a token is its balance
     change. Either must be exactly the order's input. */
  let debit: bigint;
  let otherSol: bigint | null;
  if (order.native) {
    if (facts.walletLamports === null) return settle("unsupported", "sol_unaccounted");
    /* Everything the wallet's SOL fell by beyond the fee and its deposits:
       the SOL sold, plus anything it paid on the side (a tip, say). The two
       are told apart only by the transaction's own transfers: the one into
       the account it wraps is the sale, the rest are other SOL — and only
       when they add up to exactly what left. */
    const spent = -(BigInt(facts.walletLamports) + wrapped) - fee - rent;
    if (spent <= ZERO) return settle("rejected", "wrong_input");
    const flows = facts.solFlows;
    if (spent === expected) {
      debit = expected;
      otherSol = ZERO;
    } else if (flows !== null && BigInt(flows.wrapped) === expected && spent === expected + BigInt(flows.other)) {
      debit = expected;
      otherSol = BigInt(flows.other);
    } else {
      return settle("unsupported", "sol_unaccounted", { inputDebit: spent.toString() });
    }
  } else {
    debit = -deltaOf(facts.walletChanges, order.inputMint);
    otherSol = facts.walletLamports === null ? null : -BigInt(facts.walletLamports) - fee - rent;
    if (debit <= ZERO) return settle("rejected", "wrong_input");
    if (debit !== expected) return settle("rejected", "size_mismatch", { inputDebit: debit.toString() });
  }

  /* The output: canonical USDC, to this wallet. */
  const credit = order.outputMint === USDC_MINT ? deltaOf(facts.walletChanges, USDC_MINT) : ZERO;
  if (credit <= ZERO) return settle("rejected", "no_usdc_credit", { inputDebit: debit.toString() });

  const amounts = { inputDebit: debit.toString(), outputCredit: credit.toString(), otherSolLamports: otherSol === null ? null : otherSol.toString() };

  /* Nothing else of the wallet's moved. Wrapped SOL is the input when the
     input is SOL, and is accounted for above. */
  const accounted = new Set([USDC_MINT, order.native ? WSOL_MINT : order.inputMint]);
  if (facts.walletChanges.some((change) => !accounted.has(change.mint) && BigInt(change.delta) !== ZERO)) {
    return settle("unsupported", "extra_movements", amounts);
  }
  return settle("verified", null, amounts);
}

/* ---------------------------------------------------------------------------
   The wallet's SOL transfers

   Read from the instructions the transaction ran (lib/solana/rpc.ts lists
   them, inner ones included): a System Program transfer (instruction 2: a
   u32 index, then u64 lamports, little-endian; accounts from, to) out of
   the wallet. One into an account the transaction also syncs as wrapped SOL
   (SPL Token instruction 17, SyncNative) is SOL going into the swap; any
   other leaves the wallet for good.
--------------------------------------------------------------------------- */

const SYSTEM_PROGRAM = "11111111111111111111111111111111";
const TOKEN_PROGRAMS = new Set(["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"]);
const SYSTEM_TRANSFER = 2;
const SYNC_NATIVE = 17;

function u64le(data: Uint8Array, offset: number): bigint {
  let value = ZERO;
  for (let index = 7; index >= 0; index -= 1) value = (value << BigInt(8)) | BigInt(data[offset + index] ?? 0);
  return value;
}

export function solOutflows(
  instructions: ReadonlyArray<{ programId: string; accounts: readonly string[]; data: Uint8Array }>,
  wallet: string,
): { wrapped: string; other: string } {
  const synced = new Set(
    instructions
      .filter((instruction) => TOKEN_PROGRAMS.has(instruction.programId) && instruction.data.length === 1 && instruction.data[0] === SYNC_NATIVE)
      .map((instruction) => instruction.accounts[0])
      .filter((account): account is string => account !== undefined),
  );
  let wrapped = ZERO;
  let other = ZERO;
  for (const instruction of instructions) {
    if (instruction.programId !== SYSTEM_PROGRAM || instruction.data.length !== 12) continue;
    const kind = instruction.data[0] | (instruction.data[1] << 8) | (instruction.data[2] << 16) | (instruction.data[3] << 24);
    if (kind !== SYSTEM_TRANSFER) continue;
    const [from, to] = instruction.accounts;
    if (from !== wallet || to === undefined || to === wallet) continue;
    const lamports = u64le(instruction.data, 4);
    if (synced.has(to)) wrapped += lamports;
    else other += lamports;
  }
  return { wrapped: wrapped.toString(), other: other.toString() };
}

/* ---------------------------------------------------------------------------
   The figures
--------------------------------------------------------------------------- */

/** USDC is printed at its own resolution: six places, one base unit. */
const USDC_PLACES = 6;
const BPS_PLACES = 2;

export interface Difference {
  /** Later minus earlier, USDC: negative is less USDC. */
  usdc: string;
  /** The same against the earlier figure, basis points. */
  bps: string;
}

export type BenchmarkFigure =
  | {
      usdc: string;
      /** CoinGecko's figures as read at review time. */
      tokenPriceUsd: string;
      usdcPriceUsd: string;
      basis: "aggregate" | "onchain";
      observedAt: string;
      observedBy: "provider" | "fetch";
      usdcObservedAt: string;
      fetchedAt: string | null;
      stale: boolean;
    }
  | { usdc: null; reason: "not_read" | "no_token_price" | "no_usdc_price" };

export interface ReceiptFigures {
  unit: "USDC";
  /** The input all three figures are for, base units and decimal. */
  input: { amount: string; amountDecimal: string; decimals: number };
  benchmark: BenchmarkFigure;
  quote: {
    usdc: string;
    minUsdc: string | null;
    quotedAt: string;
    router: string | null;
    routeLabels: string[];
    feeBps: number | null;
    priceImpactPct: string | null;
    /** The network fees Jupiter estimated for the wallet, lamports — an estimate, not the fee paid. */
    estimatedNetworkLamports: string | null;
  };
  /** Only on a verified receipt. */
  fill: { usdc: string; at: string | null; slot: number } | null;
  benchmarkToQuote: Difference | null;
  quoteToFill: Difference | null;
  benchmarkToFill: Difference | null;
}

function asRatio(value: Dec): Ratio {
  return { num: value.n, den: BigInt(10) ** BigInt(value.s) };
}

function minus(a: Ratio, b: Ratio): Ratio {
  return { num: a.num * b.den - b.num * a.den, den: a.den * b.den };
}

function over(a: Ratio, b: Ratio): Ratio | null {
  if (b.num === ZERO) return null;
  const num = a.num * b.den;
  const den = a.den * b.num;
  return den < ZERO ? { num: -num, den: -den } : { num, den };
}

function difference(later: Ratio, earlier: Ratio): Difference | null {
  if (earlier.num <= ZERO) return null;
  const gap = minus(later, earlier);
  const share = over(gap, earlier);
  if (share === null) return null;
  return { usdc: ratioToString(gap, USDC_PLACES), bps: ratioToString(scaleRatio(share, 10_000), BPS_PLACES) };
}

function benchmarkOf(benchmark: SaleReference | null, units: Dec): { figure: BenchmarkFigure; value: Ratio | null } {
  if (benchmark === null) return { figure: { usdc: null, reason: "not_read" }, value: null };
  const tokenUsd = benchmark.token === null ? null : parseDec(benchmark.token.priceUsd);
  if (benchmark.token === null || tokenUsd === null || tokenUsd.n <= ZERO) return { figure: { usdc: null, reason: "no_token_price" }, value: null };
  const usdcUsd = benchmark.usdc === null ? null : parseDec(benchmark.usdc.priceUsd);
  if (benchmark.usdc === null || usdcUsd === null || usdcUsd.n <= ZERO) return { figure: { usdc: null, reason: "no_usdc_price" }, value: null };
  /* input × token USD ÷ USDC USD, kept a fraction until printed. */
  const value = ratio({ n: units.n * tokenUsd.n, s: units.s + tokenUsd.s }, usdcUsd);
  if (value === null) return { figure: { usdc: null, reason: "no_usdc_price" }, value: null };
  return {
    value,
    figure: {
      usdc: ratioToString(value, USDC_PLACES),
      tokenPriceUsd: benchmark.token.priceUsd,
      usdcPriceUsd: benchmark.usdc.priceUsd,
      basis: benchmark.token.basis,
      observedAt: benchmark.token.observedAt,
      observedBy: benchmark.token.observedBy,
      usdcObservedAt: benchmark.usdc.observedAt,
      fetchedAt: benchmark.fetchedAt,
      stale: benchmark.token.stale || benchmark.usdc.stale,
    },
  };
}

/** The benchmark, the quote and the fill for one order, in USDC, with the gaps between them. */
export function receiptFigures(input: {
  order: {
    inAmount: string;
    outAmount: string;
    minOutAmount: string | null;
    quotedAt: string;
    router: string | null;
    routeLabels: string[];
    feeBps: number | null;
    priceImpactPct: string | null;
    networkFees: NetworkFees | null;
    benchmark: SaleReference | null;
  };
  inputDecimals: number;
  outputDecimals: number;
  /** The verified fill, or null while there is none. */
  fill: { outputCredit: string; blockTime: string | null; slot: number } | null;
}): ReceiptFigures {
  const { order, inputDecimals, outputDecimals } = input;
  const units = fromBase(BigInt(order.inAmount), inputDecimals);
  const benchmark = benchmarkOf(order.benchmark, units);
  const quote = fromBase(BigInt(order.outAmount), outputDecimals);
  const fill = input.fill === null ? null : fromBase(BigInt(input.fill.outputCredit), outputDecimals);

  return {
    unit: "USDC",
    input: { amount: order.inAmount, amountDecimal: toDecimalString(units), decimals: inputDecimals },
    benchmark: benchmark.figure,
    quote: {
      usdc: toDecimalString(quote),
      minUsdc: order.minOutAmount === null ? null : exactAmount(order.minOutAmount, outputDecimals),
      quotedAt: order.quotedAt,
      router: order.router,
      routeLabels: order.routeLabels,
      feeBps: order.feeBps,
      priceImpactPct: order.priceImpactPct,
      estimatedNetworkLamports: order.networkFees?.totalLamports ?? null,
    },
    fill: input.fill === null || fill === null ? null : { usdc: toDecimalString(fill), at: input.fill.blockTime, slot: input.fill.slot },
    benchmarkToQuote: benchmark.value === null ? null : difference(asRatio(quote), benchmark.value),
    quoteToFill: fill === null ? null : difference(asRatio(fill), asRatio(quote)),
    benchmarkToFill: fill === null || benchmark.value === null ? null : difference(asRatio(fill), benchmark.value),
  };
}

/* ---------------------------------------------------------------------------
   The receipt as the page is given it
--------------------------------------------------------------------------- */

export interface SaleReceipt {
  orderId: string;
  selectionId: string;
  /** The signature recorded when the order was sent: the one this receipt is about. */
  signature: string;
  token: { mint: string; symbol: string | null; native: boolean; verified: boolean; decimals: number };
  outputDecimals: number;
  percents: number[];
  /** What Jupiter answered when it was sent: in flight, accepted, or refused. */
  submission: "submitting" | "submitted" | "failed";
  submittedAt: string | null;
  status: ReceiptStatus;
  code: ReceiptCode | null;
  /** When the chain was read for this answer; null when it was not read here (a listed sale not checked yet). */
  checkedAt: string | null;
  /** Whether this is the stored record (a settled outcome) rather than a fresh look. */
  settled: boolean;
  slot: number | null;
  blockTime: string | null;
  figures: ReceiptFigures;
  /** The SOL side, from the chain: the fee paid, token-account deposits, and anything else. Whenever the order's own transaction landed. */
  network: { feeLamports: string; rentLamports: string | null; otherSolLamports: string | null } | null;
  /** Every net change of the wallet's tokens, when the transaction was read. */
  movements: TokenMovement[];
  /** The exit check's indicative quote for this size, before any wallet was named: context, never a figure above. */
  indicative: { outAmount: string; quotedAt: string; router: string | null; checkedAt: string } | null;
}

/** Whether a stored receipt's outcome is final: anything but pending is. */
export function isSettled(status: ReceiptStatus): status is SettledStatus {
  return status !== "pending";
}
