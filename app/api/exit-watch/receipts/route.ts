import { NextResponse } from "next/server";
import { getSessionUser, profileUnavailable } from "@/lib/auth/session";
import { listSales, verifySale } from "@/lib/exitWatch/receiptServer";
import { rateLimited } from "@/lib/personalized/session";

/* ---------------------------------------------------------------------------
   /api/exit-watch/receipts — execution receipts for sales started from
   Exit Watch.

   GET  — this account's sales, newest first: each order that was sent, with
          its settled receipt or as pending. Reads the database only.
   POST — { orderId, signature? }: checks one sale's transaction on-chain
          and answers its receipt. A settled receipt is answered from the
          record, never re-read; a pending one is read again. `signature`,
          when the browser sends the one it was given, must be the order's
          own; a different one is refused and nothing is checked or stored.

   Signed in only; every read is scoped to the session's account. Nothing
   here quotes, signs or sends (lib/exitWatch/receiptServer.ts).
--------------------------------------------------------------------------- */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CHECKS_PER_MINUTE = 20;

function reply(status: number, body: Record<string, unknown>): NextResponse {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}

export async function GET(request: Request): Promise<NextResponse> {
  const user = await getSessionUser(request);
  if (user === null) return reply(401, { error: "Sign in to see your receipts.", code: "unauthorized" });
  if (user.userId === null) return profileUnavailable("Exit Watch receipts");
  const result = await listSales(user.userId);
  if (!result.ok) return reply(result.status, { error: result.error, code: result.code });
  return reply(200, { receipts: result.receipts });
}

export async function POST(request: Request): Promise<NextResponse> {
  const user = await getSessionUser(request);
  if (user === null) return reply(401, { error: "Sign in to check a receipt.", code: "unauthorized" });
  if (user.userId === null) return profileUnavailable("Exit Watch receipts");
  if (rateLimited(`exit-watch-receipt:user:${user.privyDid}`, CHECKS_PER_MINUTE)) {
    return reply(429, { error: "Too many checks at once. Try again in a minute.", code: "rate_limited" });
  }

  let body: { orderId?: unknown; signature?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return reply(400, { error: "Expected a JSON object.", code: "invalid_body" });
  }
  if (body === null || typeof body !== "object") return reply(400, { error: "Expected a JSON object.", code: "invalid_body" });

  const result = await verifySale({ userId: user.userId, orderId: body.orderId, signature: body.signature });
  if (!result.ok) return reply(result.status, { error: result.error, code: result.code });
  return reply(200, { receipt: result.receipt });
}
