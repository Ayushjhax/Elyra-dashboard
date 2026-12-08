import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { mintDecimals, runExitScan, USDC_MINT } from "@/lib/exitWatch/check";
import { DEFAULT_TOLERANCE_BPS, parseTolerance } from "@/lib/exitWatch/engine";
import { PassportError } from "@/lib/passport/server";
import { rateLimited } from "@/lib/personalized/session";
import { RpcUnconfiguredError } from "@/lib/solana/rpc";

/* ---------------------------------------------------------------------------
   POST /api/exit-watch/scan — the signed-in wallet's holdings, each quoted
   for its full exit. Read-only.

     { "toleranceBps": "100" }    optional, 0 to 10,000

   Reads the session's own Solana wallet on the server (never an address
   from the request), prices its eligible holdings in one batched CoinGecko
   read and quotes at most five of them, two at a time
   (lib/exitWatch/check.ts). Nothing is signed, built or stored.
--------------------------------------------------------------------------- */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** A scan is up to five quotes; a person re-runs it, they do not poll it. */
const SCAN_PER_MINUTE = 4;
/** Shared with single checks: the process-wide quote budget (app/api/exit-watch/check/route.ts). */
const ALL_PER_MINUTE = 20;

function refuse(status: number, code: string, error: string): NextResponse {
  return NextResponse.json({ error, code }, { status, headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown = {};
  try {
    const text = await request.text();
    body = text.trim() === "" ? {} : JSON.parse(text);
  } catch {
    return refuse(400, "invalid_body", "Expected a JSON object.");
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return refuse(400, "invalid_body", "Expected a JSON object.");
  const raw = (body as { toleranceBps?: unknown }).toleranceBps;
  const tolerance = parseTolerance(raw === undefined ? DEFAULT_TOLERANCE_BPS : raw);
  if (tolerance === null) return refuse(400, "invalid_tolerance", "The tolerance must be between 0 and 10,000 basis points, with at most four decimal places.");

  const user = await getSessionUser(request);
  if (user === null) return refuse(401, "unauthorized", "Sign in to scan your wallet.");
  if (user.solanaAddress === null) return refuse(400, "no_wallet", "This account has no Solana wallet to read.");
  if (rateLimited(`exit-scan:user:${user.privyDid}`, SCAN_PER_MINUTE)) return refuse(429, "rate_limited", "Too many scans. Try again in a minute.");
  if (rateLimited("exit-check:all", ALL_PER_MINUTE)) return refuse(429, "rate_limited", "Exit Watch is busy. Try again in a minute.");

  try {
    const outputDecimals = await mintDecimals(USDC_MINT);
    const scan = await runExitScan(user.solanaAddress, tolerance, outputDecimals);
    return NextResponse.json(scan, { headers: { "cache-control": "no-store" } });
  } catch (error: unknown) {
    if (error instanceof RpcUnconfiguredError) return refuse(503, "rpc_unconfigured", "Solana is not configured on this server.");
    if (error instanceof PassportError) return refuse(error.status === 503 ? 503 : 502, "mint_unreadable", error.message);
    return refuse(502, "chain_unavailable", "The Solana network could not be read. Try again shortly.");
  }
}
