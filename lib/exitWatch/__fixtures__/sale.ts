import { getBase58Decoder, getBase58Encoder } from "@solana/kit";
import { FIXTURE_MINT, fixtureCheck, fixtureStep } from "@/lib/exitWatch/__fixtures__/check";
import type { ExitCheck, ExitPosition } from "@/lib/exitWatch/types";

/* A holding's exit check and real Solana wire transactions, for the
   Exit Watch sale tests. Test-only: nothing outside a *.test.ts imports it. */

export const WALLET = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
export const OTHER_WALLET = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
export const SYSTEM_PROGRAM = "11111111111111111111111111111111";

/** A check of the session wallet's 1,000 WIF, run a moment ago: 25% and 100% quoted, 50% with no route. */
export function holdingCheck(over: Partial<ExitCheck> = {}): ExitCheck {
  const base = fixtureCheck({ checkedAt: new Date(Date.now() - 1_000).toISOString() });
  return {
    ...base,
    position: { ...base.position, kind: "holding", sampleId: null, illustrative: false, balanceReadAt: base.checkedAt },
    steps: [
      fixtureStep("250000000", "250", [25], {
        quote: { ...fixtureStep("250000000", "250", [25]).quote!, outAmount: "246190000", outAmountDecimal: "246.19" },
        referenceUsd: "250",
        quotedUsd: "246.19",
        differenceUsd: "3.81",
        shortfallBps: "152.4",
        withinTolerance: false,
      }),
      fixtureStep("500000000", "500", [50], { status: "no_route", quote: null, referenceUsd: "500", quotedUsd: null, differenceUsd: null, shortfallBps: null, withinTolerance: null }),
      fixtureStep("1000000000", "1000", [100]),
    ],
    ...over,
  };
}

/** The wallet's position as lib/exitWatch/check.ts reads it: `amount` is what one swap can spend. */
export function holding(amount: string, over: Partial<ExitPosition> = {}): ExitPosition {
  return {
    kind: "holding",
    sampleId: null,
    mint: FIXTURE_MINT,
    native: false,
    symbol: "WIF",
    name: "dogwifhat",
    verified: true,
    decimals: 6,
    amount,
    amountDecimal: amount,
    heldAmount: null,
    reservedAmount: null,
    illustrative: false,
    balanceReadAt: new Date().toISOString(),
    ...over,
  };
}

/**
 * A legacy transaction on the wire, base64: one signer (`feePayer`), the
 * System Program, a blockhash of `blockhash` repeated, no instructions.
 * Unsigned, its signature is 64 zero bytes; signed, `signature`.
 */
export function wireTransaction(input: { feePayer: string; signature?: Uint8Array; blockhash?: number }): string {
  const encode = getBase58Encoder();
  const message = [
    1, 0, 1, // one required signature, no read-only signed, one read-only unsigned
    2, // two account keys
    ...encode.encode(input.feePayer),
    ...encode.encode(SYSTEM_PROGRAM),
    ...new Array<number>(32).fill(input.blockhash ?? 7),
    0, // no instructions
  ];
  const signature = input.signature ?? new Uint8Array(64);
  return Buffer.from(Uint8Array.from([1, ...signature, ...message])).toString("base64");
}

/** Sixty-four bytes standing for a wallet's signature, and the base58 id they make. */
export function fakeSignature(seed = 9): { bytes: Uint8Array; id: string } {
  const bytes = Uint8Array.from({ length: 64 }, (_, index) => (seed * 31 + index * 7) % 251 || 1);
  return { bytes, id: getBase58Decoder().decode(bytes) };
}
