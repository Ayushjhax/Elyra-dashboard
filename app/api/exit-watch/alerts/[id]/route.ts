import { NextResponse } from "next/server";
import { getSessionUser, profileUnavailable } from "@/lib/auth/session";
import { holdingPosition } from "@/lib/exitWatch/check";
import { parseWatchPatch } from "@/lib/exitWatch/watch";
import { deleteWatch, patchColumns, readWatch, ruleFrom, writePatch, type WatchStoreFailure } from "@/lib/exitWatch/watchStore";
import { PassportError } from "@/lib/passport/server";
import { rateLimited } from "@/lib/personalized/session";
import { RpcUnconfiguredError } from "@/lib/solana/rpc";

/* ---------------------------------------------------------------------------
   One of the signed-in account's Exit Watch alerts.

     PATCH { action: "pause" | "resume" }
           { action: "resize", amount }        watch what the wallet holds now
           { action: "limit", maxShortfallBps }
     DELETE

   Scoped by account: another account's id is answered exactly as an id
   that does not exist. Resuming, resizing and a new limit start the rule
   from a fresh baseline (lib/exitWatch/watchStore.ts, `patchColumns`). A
   resize is checked against the rule's own wallet, read now, and only that
   wallet's session may make one.
--------------------------------------------------------------------------- */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHANGES_PER_MINUTE = 20;

function reply(status: number, body: Record<string, unknown>): NextResponse {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}

function storeFailure(reason: WatchStoreFailure): NextResponse {
  return reason === "unconfigured"
    ? reply(503, { error: "Exit Watch alerts are not set up on this server yet.", code: "unconfigured", unconfigured: true })
    : reply(503, { error: "Exit Watch alerts could not be reached. Try again shortly.", code: "unavailable" });
}

const NOT_FOUND = { error: "There is no Exit Watch alert by that id.", code: "not_found" };

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const user = await getSessionUser(request);
  if (user === null) return reply(401, { error: "Sign in to manage your Exit Watch alerts.", code: "unauthorized" });
  if (user.userId === null) return profileUnavailable("Exit Watch alerts");
  if (rateLimited(`exit-watch-rule:user:${user.privyDid}`, CHANGES_PER_MINUTE)) {
    return reply(429, { error: "Too many changes. Try again in a minute.", code: "rate_limited" });
  }

  const { id } = await context.params;
  if (!UUID.test(id)) return reply(404, NOT_FOUND);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return reply(400, { error: "Expected a JSON object.", code: "invalid_body" });
  }
  const patch = parseWatchPatch(body);
  if ("error" in patch) return reply(400, { error: patch.error, code: patch.code });

  const read = await readWatch(user.userId, id);
  if (!read.ok) return storeFailure(read.reason);
  const row = read.row;
  if (row === null) return reply(404, NOT_FOUND);

  let balance: { units: string; at: string } | null = null;
  if (patch.action === "resize") {
    /* The holding is the rule's wallet, and only that wallet's session resizes it. */
    if (user.solanaAddress !== row.owner) {
      return reply(403, { error: "This alert watches another wallet. Sign in with that wallet to change its size.", code: "other_wallet" });
    }
    try {
      const position = await holdingPosition(row.owner, row.native ? "SOL" : row.mint);
      const available = "code" in position ? "0" : position.amount;
      if (BigInt(patch.amount) > BigInt(available)) {
        return reply(400, { error: "That is more than this wallet can sell in one swap now.", code: "above_balance", available });
      }
      balance = { units: available, at: "code" in position ? new Date().toISOString() : (position.balanceReadAt ?? new Date().toISOString()) };
    } catch (error: unknown) {
      if (error instanceof RpcUnconfiguredError) return reply(503, { error: "Solana is not configured on this server.", code: "rpc_unconfigured" });
      if (error instanceof PassportError) return reply(error.status === 503 ? 503 : 502, { error: error.message, code: "mint_unreadable" });
      return reply(502, { error: "The Solana network could not be read. Try again shortly.", code: "chain_unavailable" });
    }
  }

  /* Pausing a paused rule changes nothing, and says so. */
  if (patch.action === "pause" && row.status === "paused") return reply(200, { rule: ruleFrom(row) });

  const written = await writePatch(user.userId, row, patchColumns(row, patch, new Date().toISOString(), balance));
  if (!written.ok) {
    if (written.reason === "conflict") return reply(409, { error: "The alert changed while this was saved. Try again.", code: "conflict" });
    if (written.reason === "duplicate") return reply(409, { error: "You already watch this exact size.", code: "duplicate" });
    if (written.reason === "not_found") return reply(404, NOT_FOUND);
    return storeFailure(written.reason);
  }
  return reply(200, { rule: written.rule });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const user = await getSessionUser(request);
  if (user === null) return reply(401, { error: "Sign in to manage your Exit Watch alerts.", code: "unauthorized" });
  if (user.userId === null) return profileUnavailable("Exit Watch alerts");

  const { id } = await context.params;
  if (!UUID.test(id)) return reply(404, NOT_FOUND);

  const outcome = await deleteWatch(user.userId, id);
  if (!outcome.ok) return storeFailure(outcome.reason);
  if (!outcome.deleted) return reply(404, NOT_FOUND);
  return reply(200, { deleted: id });
}
