import { NextResponse } from "next/server";
import { getSessionUser, profileUnavailable } from "@/lib/auth/session";
import { USDC_MINT } from "@/lib/exitWatch/check";
import { MAX_CHECK_BYTES, verifyCheckSeal } from "@/lib/exitWatch/seal";
import { listChecks, saveCheck, type StoreFailure } from "@/lib/exitWatch/snapshots";
import { rateLimited } from "@/lib/personalized/session";
import { isSolanaAddress } from "@/lib/solana/address";

/* ---------------------------------------------------------------------------
   Exit Watch history — the signed-in account's own saved checks.

     GET  ?mint=<mint>[&output=<mint>]   one position's saved checks, newest
                                          first (output defaults to USDC)
     POST { check, seal }                 save a check the server computed

   A save stores only what the check route computed and sealed for this
   account (lib/exitWatch/seal.ts): an edited figure, another account's
   check or an old one is refused, and the same check saved twice is one
   row. Nothing here runs a check or reads a provider; a signed-out caller
   has no history and can save nothing, so a public sample run while
   signed out is never stored.
--------------------------------------------------------------------------- */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SAVES_PER_MINUTE = 20;
/** The body is the check plus a seal; anything far larger is not one. */
const MAX_BODY_CHARS = MAX_CHECK_BYTES + 4_096;

const FEATURE = "Exit Watch history";

function reply(status: number, body: Record<string, unknown>): NextResponse {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}

function refuse(status: number, code: string, error: string): NextResponse {
  return reply(status, { error, code });
}

function storeFailure(reason: StoreFailure): NextResponse {
  if (reason === "full") return refuse(409, "history_full", "This account's Exit Watch history is full. Delete older saved checks to save new ones.");
  if (reason === "unconfigured") return reply(503, { error: "Saved checks are not set up on this server yet.", code: "unconfigured", unconfigured: true });
  return refuse(503, "unavailable", "Saved checks could not be reached. Try again shortly.");
}

export async function GET(request: Request): Promise<NextResponse> {
  const user = await getSessionUser(request);
  if (user === null) return refuse(401, "unauthorized", "Sign in to see your saved checks.");
  if (user.userId === null) return profileUnavailable(FEATURE);

  const params = new URL(request.url).searchParams;
  const mint = params.get("mint") ?? "";
  const output = params.get("output") ?? USDC_MINT;
  if (!isSolanaAddress(mint)) return refuse(400, "invalid_mint", "Name the token by its mint address.");
  if (!isSolanaAddress(output)) return refuse(400, "invalid_output", "Name the output token by its mint address.");

  const listed = await listChecks(user.userId, { mint, outputMint: output });
  if (!listed.ok) return storeFailure(listed.reason);
  return reply(200, { checks: listed.checks, unverified: listed.unverified });
}

export async function POST(request: Request): Promise<NextResponse> {
  const user = await getSessionUser(request);
  if (user === null) return refuse(401, "unauthorized", "Sign in to save a check.");
  if (user.userId === null) return profileUnavailable(FEATURE);
  if (rateLimited(`exit-save:user:${user.privyDid}`, SAVES_PER_MINUTE)) return refuse(429, "rate_limited", "Too many saves. Try again in a minute.");

  const text = await request.text();
  if (text.length > MAX_BODY_CHARS) return refuse(413, "too_large", "That check is larger than any this server makes.");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return refuse(400, "invalid_body", "Expected a JSON object.");
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return refuse(400, "invalid_body", "Expected a JSON object.");
  const { check, seal } = body as { check?: unknown; seal?: unknown };

  let verdict: ReturnType<typeof verifyCheckSeal>;
  try {
    verdict = verifyCheckSeal({ userId: user.userId, check, seal, now: Date.now() });
  } catch {
    /* No CREDENTIALS_ENC_KEY: no check was sealed, so none can be saved. */
    return reply(503, { error: "Saving checks is not set up on this server.", code: "unconfigured", unconfigured: true });
  }
  if (!verdict.ok) {
    const status = verdict.code === "invalid_seal" ? 403 : verdict.code === "too_large" ? 413 : 400;
    return refuse(status, verdict.code, verdict.error);
  }

  const saved = await saveCheck(user.userId, verdict.check, verdict.digest);
  if (!saved.ok) return storeFailure(saved.reason);
  return reply(saved.created ? 201 : 200, {
    created: saved.created,
    saved: { id: saved.saved.id, savedAt: saved.saved.savedAt, digest: saved.saved.digest, checkedAt: verdict.check.checkedAt },
  });
}
