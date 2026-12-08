import "server-only";

import { createHash, createHmac } from "node:crypto";
import { safeEqual } from "@/lib/crypto/credentials";
import { decodeKey, required } from "@/lib/env";
import { canonicalJson } from "@/lib/exitWatch/canonical";
import type { ExitCheck } from "@/lib/exitWatch/types";
import { isSolanaAddress } from "@/lib/solana/address";

/* ---------------------------------------------------------------------------
   Sealing an exit check, so only a result this server computed is saved.

     ISSUE   POST /api/exit-watch/check answers a signed-in person with the
             check and `seal` = HMAC(key, account id ‖ SHA-256 of the
             check's canonical JSON).
     SAVE    POST /api/exit-watch/snapshots takes the check back with its
             seal and stores it only if the seal is this server's, for this
             account, over these exact contents, and the check is recent.

   So a saved check is the server's own figures, byte for byte: a browser
   that edits one number changes the digest and the seal no longer matches;
   a seal issued to one account does not save into another; and the same
   check saved twice has the same digest, which the table holds unique per
   account. The key is derived from CREDENTIALS_ENC_KEY with its own purpose
   label, as the EVM transaction seal's is (lib/evm/tx.ts), so the two can
   never stand in for each other.
--------------------------------------------------------------------------- */

/** How long after a check it may still be saved: long enough to read it, too short to be a back door for old results. */
export const SEAL_TTL_MS = 30 * 60_000;
/** The largest check stored, as canonical JSON. A full check is a few kilobytes. */
export const MAX_CHECK_BYTES = 200_000;

function sealKey(): Buffer {
  const base = decodeKey(required("CREDENTIALS_ENC_KEY"));
  if (base === null) throw new Error("CREDENTIALS_ENC_KEY is not a usable key.");
  return createHash("sha256").update("elyra:exit-watch-check-seal:v1").update(base).digest();
}

/** The check without its seal, if a client sent the whole response back. */
function unsealed(check: ExitCheck & { seal?: unknown }): ExitCheck {
  const { seal: _seal, ...rest } = check;
  void _seal;
  return rest;
}

/** SHA-256 of the check's canonical JSON, hex. */
export function checkDigest(check: ExitCheck): string {
  return createHash("sha256").update(canonicalJson(unsealed(check))).digest("hex");
}

export function sealWith(key: Buffer, userId: string, digest: string): string {
  return createHmac("sha256", key).update(`${userId}\n${digest}`).digest("hex");
}

/** The seal sent with a check to the account `userId`. */
export function sealCheck(userId: string, check: ExitCheck, key: Buffer = sealKey()): string {
  return sealWith(key, userId, checkDigest(check));
}

/**
 * Whether a value is shaped like an exit check this server makes — the
 * fields the store indexes and the history compares. The seal proves the
 * contents; this keeps a malformed body from reaching the hash at all.
 */
export function isExitCheck(value: unknown): value is ExitCheck {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const check = value as Partial<ExitCheck>;
  const position = check.position;
  return (
    check.kind === "exit_check" &&
    check.estimate === "indicative" &&
    typeof check.checkedAt === "string" &&
    Number.isFinite(Date.parse(check.checkedAt)) &&
    position !== undefined &&
    position !== null &&
    (position.kind === "holding" || position.kind === "sample") &&
    typeof position.mint === "string" &&
    isSolanaAddress(position.mint) &&
    typeof position.native === "boolean" &&
    (position.kind === "holding" || typeof position.sampleId === "string") &&
    check.output !== undefined &&
    typeof check.output.mint === "string" &&
    typeof check.output.decimals === "number" &&
    Array.isArray(check.steps) &&
    check.steps.every((step) => typeof step?.amount === "string" && /^\d+$/.test(step.amount)) &&
    check.tolerance !== undefined &&
    typeof check.tolerance.bps === "string"
  );
}

export type SealVerdict =
  | { ok: true; check: ExitCheck; digest: string }
  | { ok: false; code: "invalid_check" | "too_large" | "invalid_seal" | "expired"; error: string };

/** Holds a check sent back for saving to the seal this server issued for `userId`. */
export function verifyCheckSeal(input: { userId: string; check: unknown; seal: unknown; now: number; key?: Buffer }): SealVerdict {
  if (!isExitCheck(input.check)) return { ok: false, code: "invalid_check", error: "That is not an exit check this server made." };
  const check = unsealed(input.check);
  if (canonicalJson(check).length > MAX_CHECK_BYTES) return { ok: false, code: "too_large", error: "That check is larger than any this server makes." };
  const digest = checkDigest(check);
  const key = input.key ?? sealKey();
  if (typeof input.seal !== "string" || !/^[0-9a-f]{64}$/.test(input.seal) || !safeEqual(sealWith(key, input.userId, digest), input.seal)) {
    return { ok: false, code: "invalid_seal", error: "This check was not computed by Elyra for this account, or it was changed, so it was not saved." };
  }
  const at = Date.parse(check.checkedAt);
  if (input.now - at > SEAL_TTL_MS || at > input.now + 60_000) {
    return { ok: false, code: "expired", error: "This check is too old to save. Run it again, then save the new one." };
  }
  return { ok: true, check, digest };
}
