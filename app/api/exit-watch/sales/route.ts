import { NextResponse } from "next/server";
import { getSessionUser, profileUnavailable } from "@/lib/auth/session";
import { mintDecimals, USDC_MINT } from "@/lib/exitWatch/check";
import { createSelection } from "@/lib/exitWatch/saleServer";
import { verifyCheckSeal } from "@/lib/exitWatch/seal";
import { rateLimited } from "@/lib/personalized/session";

/* ---------------------------------------------------------------------------
   POST /api/exit-watch/sales — "Review swap" on one row of an exit check.

   Body: { check, seal, amount } — the check exactly as this server answered
   it (with the seal it issued to this account), and the row's amount in
   base units.

   The selection is the server's own record, never the browser's figures:
   the check must carry this account's seal over its exact contents and be
   under 30 minutes old (lib/exitWatch/seal.ts); the row must be one
   Jupiter quoted; the position must be a holding — a sample's quantity is
   illustrative and stays read-only; and the session's wallet, read from the
   chain now, must still be able to sell that size. It answers with the
   selection, which fills Elyra's swap dialog. Nothing is quoted, signed or
   sent here.
--------------------------------------------------------------------------- */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SELECTIONS_PER_MINUTE = 10;

function reply(status: number, body: Record<string, unknown>): NextResponse {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request): Promise<NextResponse> {
  const user = await getSessionUser(request);
  if (user === null) return reply(401, { error: "Sign in to review a sale.", code: "unauthorized" });
  if (user.userId === null) return profileUnavailable("Exit Watch sales");
  if (user.solanaAddress === null) return reply(400, { error: "This account has no Solana wallet to sell from.", code: "no_wallet" });
  if (rateLimited(`exit-watch-sale:user:${user.privyDid}`, SELECTIONS_PER_MINUTE)) {
    return reply(429, { error: "Too many reviews at once. Try again in a minute.", code: "rate_limited" });
  }

  let body: { check?: unknown; seal?: unknown; amount?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return reply(400, { error: "Expected a JSON object.", code: "invalid_body" });
  }
  if (body === null || typeof body !== "object") return reply(400, { error: "Expected a JSON object.", code: "invalid_body" });
  if (typeof body.amount !== "string" || !/^[1-9]\d{0,38}$/.test(body.amount)) {
    return reply(400, { error: "The size must be a whole number of base units.", code: "invalid_amount" });
  }

  let verdict;
  try {
    verdict = verifyCheckSeal({ userId: user.userId, check: body.check, seal: body.seal, now: Date.now() });
  } catch {
    return reply(503, { error: "Reviewing a sale from a check isn't available on this server.", code: "unconfigured" });
  }
  if (!verdict.ok) {
    if (verdict.code === "expired") {
      return reply(409, { error: "This check is more than 30 minutes old. Run it again to review a sale.", code: "stale_check" });
    }
    return reply(verdict.code === "invalid_seal" ? 403 : 400, { error: verdict.error, code: verdict.code });
  }
  if (verdict.check.output.mint !== USDC_MINT) return reply(400, { error: "Exit Watch sells into USDC only.", code: "invalid_check" });

  let outputDecimals: number;
  try {
    outputDecimals = await mintDecimals(USDC_MINT);
  } catch {
    return reply(502, { error: "The Solana network could not be read. Try again shortly.", code: "chain_unavailable" });
  }
  if (outputDecimals !== verdict.check.output.decimals) return reply(400, { error: "This check's USDC decimals do not match the chain's.", code: "invalid_check" });

  const created = await createSelection({
    userId: user.userId,
    owner: user.solanaAddress,
    check: verdict.check,
    digest: verdict.digest,
    amount: body.amount,
    outputDecimals,
  });
  if (!created.ok) {
    return reply(created.status, { error: created.error, code: created.code, ...(created.available === undefined ? {} : { available: created.available }) });
  }
  return reply(201, { selection: created.selection });
}
