import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { holdingPosition, mintDecimals, runExitCheck, samplePosition, USDC_MINT } from "@/lib/exitWatch/check";
import { toDecimalString } from "@/lib/exitWatch/decimal";
import { parseCheckRequest } from "@/lib/exitWatch/request";
import { sampleById } from "@/lib/exitWatch/samples";
import { sealCheck } from "@/lib/exitWatch/seal";
import { keepSample, shareResult } from "@/lib/exitWatch/shared";
import type { ExitCheck, SealedExitCheck } from "@/lib/exitWatch/types";
import { PassportError } from "@/lib/passport/server";
import { rateLimited } from "@/lib/personalized/session";
import { RpcUnconfiguredError } from "@/lib/solana/rpc";

/* ---------------------------------------------------------------------------
   POST /api/exit-watch/check — an indicative exit estimate. Read-only.

     { "sample": "wif" }                 a public example, illustrative size
     { "mint": "<mint>" | "SOL" }        the signed-in wallet's own holding
     { ..., "toleranceBps": "100" }      optional, 0 to 10,000

   Nothing here signs, builds or stores a transaction, and nothing is kept:
   each answer is Jupiter's view at the moment of asking, with CoinGecko's
   on-chain price as the benchmark (lib/exitWatch/check.ts). A signed-in
   caller's answer carries a `seal` (lib/exitWatch/seal.ts) so they can save
   it to their history; saving is a separate request they make, and a
   signed-out sample check is never sealed or stored. A holding's
   quantity is read from the session's own wallet on the server, so a
   request cannot ask about a wallet it does not hold or a size it does not
   own.

   Every check spends up to five Jupiter quotes and two CoinGecko reads, so
   both kinds are capped per caller and for the whole process: samples by
   address (they need no sign-in), holdings by account. A sample is the same
   answer for every visitor, so one run is shared for a short time
   (lib/exitWatch/shared.ts) and only a run that actually quotes counts
   against the process-wide cap.
--------------------------------------------------------------------------- */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SAMPLE_PER_MINUTE = 6;
const HOLDING_PER_MINUTE = 10;
/** Five quotes each: twenty checks is a hundred quotes, past Jupiter's free tier on its own. */
const ALL_PER_MINUTE = 20;

/**
 * The check, sealed for the account when there is one. A server without
 * CREDENTIALS_ENC_KEY still answers the check; it just cannot be saved.
 */
function sealed(check: ExitCheck, userId: string | null): SealedExitCheck {
  if (userId === null) return check;
  try {
    return { ...check, seal: sealCheck(userId, check) };
  } catch {
    return { ...check, seal: null };
  }
}

/** The process-wide budget is spent: thrown inside a shared run so nothing is kept. */
class Busy extends Error {}

function refuse(status: number, code: string, error: string): NextResponse {
  return NextResponse.json({ error, code }, { status, headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return refuse(400, "invalid_body", "Expected a JSON object.");
  }
  const parsed = parseCheckRequest(body);
  if ("error" in parsed) return refuse(400, parsed.code, parsed.error);

  let ownerWallet: string | null = null;
  /* A sample needs no sign-in; a signed-in caller's sample is sealed so it can be saved. */
  const user = await getSessionUser(request).catch(() => null);
  if (parsed.kind === "sample") {
    const caller = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    if (rateLimited(`exit-check:ip:${caller}`, SAMPLE_PER_MINUTE)) return refuse(429, "rate_limited", "Too many checks. Try again in a minute.");
  } else {
    if (user === null) return refuse(401, "unauthorized", "Sign in to check your own holdings.");
    if (user.solanaAddress === null) return refuse(400, "no_wallet", "This account has no Solana wallet to read.");
    if (rateLimited(`exit-check:user:${user.privyDid}`, HOLDING_PER_MINUTE)) return refuse(429, "rate_limited", "Too many checks. Try again in a minute.");
    ownerWallet = user.solanaAddress;
  }
  if (parsed.kind === "holding" && rateLimited("exit-check:all", ALL_PER_MINUTE)) return refuse(429, "rate_limited", "Exit Watch is busy. Try again in a minute.");

  try {
    let check: ExitCheck;
    if (parsed.kind === "sample") {
      const sample = sampleById(parsed.sampleId);
      if (sample === null) return refuse(400, "unknown_sample", "There is no sample by that name.");
      check = await shareResult(
        `check:${sample.id}|${toDecimalString(parsed.tolerance)}`,
        async () => {
          if (rateLimited("exit-check:all", ALL_PER_MINUTE)) throw new Busy();
          const position = await samplePosition(sample);
          return runExitCheck(position, parsed.tolerance, await mintDecimals(USDC_MINT));
        },
        keepSample,
      );
    } else {
      const read = await holdingPosition(ownerWallet as string, parsed.mint);
      if ("code" in read) return refuse(read.code === "not_held" ? 404 : 400, read.code, read.message);
      check = await runExitCheck(read, parsed.tolerance, await mintDecimals(USDC_MINT));
    }
    return NextResponse.json(sealed(check, user?.userId ?? null), { headers: { "cache-control": "no-store" } });
  } catch (error: unknown) {
    if (error instanceof Busy) return refuse(429, "rate_limited", "Exit Watch is busy. Try again in a minute.");
    if (error instanceof RpcUnconfiguredError) return refuse(503, "rpc_unconfigured", "Solana is not configured on this server.");
    if (error instanceof PassportError) return refuse(error.status === 503 ? 503 : 502, "mint_unreadable", error.message);
    return refuse(502, "chain_unavailable", "The Solana network could not be read. Try again shortly.");
  }
}
