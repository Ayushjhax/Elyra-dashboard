import { getBase58Encoder } from "@solana/kit";
import { FIXTURE_MINT } from "@/lib/exitWatch/__fixtures__/check";
import { fakeSignature, WALLET } from "@/lib/exitWatch/__fixtures__/sale";

/* Landed transactions as a Solana node reports them, for the receipt tests:
   real legacy wire bytes (so the digest a receipt checks is computed, not
   assumed) and the node's `getTransaction` record around them — fee,
   lamports before and after, token balances, inner instructions. Test-only:
   nothing outside a *.test.ts imports it. */

export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
export const WSOL = "So11111111111111111111111111111111111111112";
export const WIF = FIXTURE_MINT;
export const SYSTEM = "11111111111111111111111111111111";
export const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
/* Plain base58 addresses standing for the wallet's token accounts, a pool and a tip account. */
export const WALLET_WIF = "6sbzC1eH4FTujJXWj51eQe25cYvr4xfXbJ1vAj7j2k5J";
export const WALLET_USDC = "3PFUsqFPYfrpSQhVmP3xg1QNtzyxBo4fNnGAZ8zbTnGq";
export const WALLET_WSOL_TEMP = "8szGkuLTAux9XMgZ2vtY39jVSowEcpBfFfD8hXSEqdGC";
export const POOL_IN = "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1";
export const POOL_USDC = "2wmVCSfPxGPjrnMMn7rchp4uaeoTqN39mXFC2zhPdri9";
export const POOL_OWNER = "GThUX1Atko4tqhN2NaiTazWSeFWMuiUvfFnyJyUghFMJ";
export const TIP = "96gYZGLnJYVFmbjzopPSU6QiEV5fGqZNyN9nmNhvrZU5";
export const WALLET_OTHER_TOKEN = "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R";
export const SWAP_PROGRAM = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";

const RENT = 2_039_280;

/** A legacy transaction on the wire, base64: signers first, then writable and read-only accounts, then instructions. */
export function legacyWire(input: {
  signers: string[];
  signatures?: Uint8Array[];
  writable: string[];
  readonly: string[];
  instructions: Array<{ program: string; accounts: string[]; data: number[] }>;
  blockhash?: number;
}): string {
  const encode = getBase58Encoder();
  const keys = [...input.signers, ...input.writable, ...input.readonly];
  const index = (address: string) => {
    const at = keys.indexOf(address);
    if (at < 0) throw new Error(`fixture: ${address} is not one of the transaction's accounts`);
    return at;
  };
  const message = [
    input.signers.length,
    0,
    input.readonly.length,
    keys.length,
    ...keys.flatMap((key) => [...encode.encode(key)]),
    ...new Array<number>(32).fill(input.blockhash ?? 7),
    input.instructions.length,
    ...input.instructions.flatMap((instruction) => [
      index(instruction.program),
      instruction.accounts.length,
      ...instruction.accounts.map(index),
      instruction.data.length,
      ...instruction.data,
    ]),
  ];
  const signatures = input.signers.map((_, at) => input.signatures?.[at] ?? new Uint8Array(64));
  return Buffer.from(Uint8Array.from([input.signers.length, ...signatures.flatMap((bytes) => [...bytes]), ...message])).toString("base64");
}

function u64(value: number | bigint): number[] {
  let rest = BigInt(value);
  const bytes: number[] = [];
  for (let at = 0; at < 8; at += 1) {
    bytes.push(Number(rest & BigInt(255)));
    rest >>= BigInt(8);
  }
  return bytes;
}

/** System Program transfer: instruction 2, then lamports. */
export function transferData(lamports: number | bigint): number[] {
  return [2, 0, 0, 0, ...u64(lamports)];
}

interface TokenBalance {
  account: string;
  mint: string;
  owner: string;
  amount: string;
  decimals: number;
}

export interface Sale {
  /** The transaction's id: its first signature. */
  signature: string;
  /** The `getTransaction` result a node answers with. */
  result: Record<string, unknown> | null;
  wire: string;
}

/**
 * A sale into USDC as it lands. Defaults: the wallet sells 250 WIF (6
 * decimals) for 246.498112 USDC, pays a 5,000-lamport fee, and already has
 * both token accounts. Each option bends one fact of it.
 */
export function landedSale(over: {
  seed?: number;
  feePayer?: string;
  blockhash?: number;
  inputMint?: string;
  debit?: bigint;
  outputMint?: string;
  credit?: bigint;
  err?: unknown;
  fee?: number;
  /** Lamports sent to a tip account by a top-level System transfer. */
  tip?: number;
  /** The wallet had no USDC account: the transaction creates it and the wallet pays its rent. */
  createUsdcAccount?: boolean;
  /** Another of the wallet's tokens also moves. */
  extra?: { mint: string; delta: bigint };
  /** Sell native SOL: wrapped into a temporary account, synced, swapped, and closed inside the transaction. */
  native?: boolean;
  /** Extra lamports the wallet loses that no transfer explains. */
  unexplainedLamports?: number;
  version?: "legacy" | 0 | 1;
  noMeta?: boolean;
  slot?: number;
  blockTime?: number;
} = {}): Sale {
  const feePayer = over.feePayer ?? WALLET;
  const signature = fakeSignature(over.seed ?? 21);
  const native = over.native === true;
  const inputMint = native ? WSOL : (over.inputMint ?? WIF);
  const debit = over.debit ?? BigInt(native ? 2_000_000_000 : 250_000_000);
  const credit = over.credit ?? BigInt(246_498_112);
  const outputMint = over.outputMint ?? USDC;
  const fee = over.fee ?? 5_000;
  const tip = over.tip ?? 0;

  const inputAccount = native ? WALLET_WSOL_TEMP : WALLET_WIF;
  const writable = [inputAccount, WALLET_USDC, POOL_IN, POOL_USDC, ...(tip > 0 ? [TIP] : []), ...(over.extra !== undefined ? [WALLET_OTHER_TOKEN] : [])];
  const readonly = [SYSTEM, TOKEN, SWAP_PROGRAM];
  const instructions = [
    ...(native
      ? [
          { program: SYSTEM, accounts: [feePayer, WALLET_WSOL_TEMP], data: transferData(debit) },
          { program: TOKEN, accounts: [WALLET_WSOL_TEMP], data: [17] },
        ]
      : []),
    { program: SWAP_PROGRAM, accounts: [feePayer, inputAccount, WALLET_USDC, POOL_IN, POOL_USDC, TOKEN], data: [229, 23, 203, 151] },
    ...(tip > 0 ? [{ program: SYSTEM, accounts: [feePayer, TIP], data: transferData(tip) }] : []),
  ];
  const wire = legacyWire({ signers: [feePayer], signatures: [signature.bytes], writable, readonly, instructions, blockhash: over.blockhash });
  const keys = [feePayer, ...writable, ...readonly];

  /* Lamports. The wallet pays the fee, any tip, any new account's rent and —
     selling SOL — the SOL itself. The temporary wrapped-SOL account opens and
     closes inside the transaction, so it is zero on both sides. */
  const walletBefore = 5_000_000_000;
  /* A failed transaction reverts everything but its fee: no token, rent or tip moves. */
  const failed = over.err !== undefined && over.err !== null;
  const rentPaid = over.createUsdcAccount === true && !failed ? RENT : 0;
  const walletAfter = failed ? walletBefore - fee : walletBefore - fee - tip - rentPaid - (native ? Number(debit) : 0) - (over.unexplainedLamports ?? 0);
  const lamports: Record<string, [number, number]> = {
    [feePayer]: [walletBefore, walletAfter],
    [inputAccount]: native ? [0, 0] : [RENT, RENT],
    [WALLET_USDC]: [over.createUsdcAccount === true ? 0 : RENT, over.createUsdcAccount === true && failed ? 0 : RENT],
    [POOL_IN]: [RENT + (native ? 900_000_000_000 : 0), RENT + (native && !failed ? 900_000_000_000 + Number(debit) : native ? 900_000_000_000 : 0)],
    [POOL_USDC]: [RENT, RENT],
    ...(tip > 0 ? { [TIP]: [1_000_000, 1_000_000 + (failed ? 0 : tip)] } : {}),
    ...(over.extra !== undefined ? { [WALLET_OTHER_TOKEN]: [RENT, RENT] } : {}),
  };

  const owner = feePayer;
  const pre: TokenBalance[] = [
    ...(native ? [] : [{ account: WALLET_WIF, mint: inputMint, owner, amount: "1000000000", decimals: 6 }]),
    ...(over.createUsdcAccount === true ? [] : [{ account: WALLET_USDC, mint: outputMint, owner, amount: "5000000", decimals: 6 }]),
    { account: POOL_IN, mint: inputMint, owner: POOL_OWNER, amount: "900000000000", decimals: native ? 9 : 6 },
    { account: POOL_USDC, mint: USDC, owner: POOL_OWNER, amount: "800000000000", decimals: 6 },
  ];
  const post: TokenBalance[] = [
    ...(native ? [] : [{ account: WALLET_WIF, mint: inputMint, owner, amount: (BigInt(1_000_000_000) - debit).toString(), decimals: 6 }]),
    { account: WALLET_USDC, mint: outputMint, owner, amount: ((over.createUsdcAccount === true ? BigInt(0) : BigInt(5_000_000)) + credit).toString(), decimals: 6 },
    { account: POOL_IN, mint: inputMint, owner: POOL_OWNER, amount: (BigInt(900_000_000_000) + debit).toString(), decimals: native ? 9 : 6 },
    { account: POOL_USDC, mint: USDC, owner: POOL_OWNER, amount: (BigInt(800_000_000_000) - credit).toString(), decimals: 6 },
  ];
  if (over.extra !== undefined) {
    pre.push({ account: WALLET_OTHER_TOKEN, mint: over.extra.mint, owner, amount: "10000000", decimals: 6 });
    post.push({ account: WALLET_OTHER_TOKEN, mint: over.extra.mint, owner, amount: (BigInt(10_000_000) + over.extra.delta).toString(), decimals: 6 });
  }

  if (failed) post.splice(0, post.length, ...pre.map((entry) => ({ ...entry })));

  const balance = (entry: TokenBalance) => ({
    accountIndex: keys.indexOf(entry.account),
    mint: entry.mint,
    owner: entry.owner,
    programId: TOKEN,
    uiTokenAmount: { amount: entry.amount, decimals: entry.decimals },
  });

  const meta = {
    err: over.err ?? null,
    fee,
    preBalances: keys.map((key) => lamports[key]?.[0] ?? 1),
    postBalances: keys.map((key) => lamports[key]?.[1] ?? 1),
    preTokenBalances: pre.map(balance),
    postTokenBalances: post.map(balance),
    loadedAddresses: { writable: [], readonly: [] },
    innerInstructions: [],
  };
  return {
    signature: signature.id,
    wire,
    result: {
      slot: over.slot ?? 389_120_455,
      blockTime: over.blockTime ?? 1_796_734_000,
      version: over.version ?? "legacy",
      meta: over.noMeta === true ? null : meta,
      transaction: [wire, "base64"],
    },
  };
}

/** A stub `fetch` answering the JSON-RPC methods a receipt calls, from a table of signatures. */
export function rpcStub(table: {
  transactions: Map<string, Record<string, unknown> | null>;
  statuses?: Map<string, Record<string, unknown> | null>;
  calls?: string[];
  fail?: boolean;
}) {
  return async (_url: string, init?: RequestInit): Promise<Response> => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { method: string; params: unknown[] };
    table.calls?.push(body.method);
    if (table.fail === true) return new Response("upstream down", { status: 503 });
    if (body.method === "getTransaction") {
      const signature = body.params[0] as string;
      return Response.json({ jsonrpc: "2.0", id: 1, result: table.transactions.get(signature) ?? null });
    }
    if (body.method === "getSignatureStatuses") {
      const [signatures] = body.params as [string[]];
      return Response.json({ jsonrpc: "2.0", id: 1, result: { context: { slot: 1 }, value: signatures.map((signature) => table.statuses?.get(signature) ?? null) } });
    }
    return Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "Method not found" } });
  };
}
