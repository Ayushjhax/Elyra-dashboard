import { NextResponse } from "next/server";
import { getSessionUser, profileUnavailable } from "@/lib/auth/session";
import { holdingPosition, mintDecimals, USDC_MINT, WSOL_MINT } from "@/lib/exitWatch/check";
import { MAX_WATCH_RULES, parseWatchRequest, rearmBps, WATCH_INTERVAL_MS } from "@/lib/exitWatch/watch";
import { createWatch, listNotices, listWatches, type WatchStoreFailure } from "@/lib/exitWatch/watchStore";
import { recipientFor } from "@/lib/notifications/deliver";
import { notificationPreferences } from "@/lib/notifications/preferences";
import { PassportError } from "@/lib/passport/server";
import { rateLimited } from "@/lib/personalized/session";
import { RpcUnconfiguredError } from "@/lib/solana/rpc";

/* ---------------------------------------------------------------------------
   Exit Watch alerts — the signed-in account's watched sizes.

     GET  ?mint=<mint>|SOL   the account's rules (one position's with a
                             mint), its latest notices, and where a crossing
                             would reach it
     POST { mint, amount, maxShortfallBps }
                             watch one exact size of one holding

   The holding is the session's own wallet, read on the server: a rule can
   only be made for a size that wallet can spend now, and it keeps that
   wallet as its owner. Nothing here quotes or trades — the scheduler takes
   the first reading on its next tick.
--------------------------------------------------------------------------- */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CREATES_PER_MINUTE = 10;

function reply(status: number, body: Record<string, unknown>): NextResponse {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}

function storeFailure(reason: WatchStoreFailure): NextResponse {
  return reason === "unconfigured"
    ? reply(503, { error: "Exit Watch alerts are not set up on this server yet.", code: "unconfigured", unconfigured: true })
    : reply(503, { error: "Exit Watch alerts could not be reached. Try again shortly.", code: "unavailable" });
}

/** The mint a request names, as rules store it: wrapped SOL's for native SOL. */
function quotedMint(mint: string): string {
  return mint === "SOL" ? WSOL_MINT : mint;
}

export async function GET(request: Request): Promise<NextResponse> {
  const user = await getSessionUser(request);
  if (user === null) return reply(401, { error: "Sign in to see your Exit Watch alerts.", code: "unauthorized" });
  if (user.userId === null) return profileUnavailable("Exit Watch alerts");
  const userId = user.userId;

  const raw = new URL(request.url).searchParams.get("mint");
  const mint = raw === null || raw.trim() === "" ? null : quotedMint(raw.trim());

  const [rules, notices, recipient, preferences] = await Promise.all([
    listWatches(userId, mint),
    listNotices(userId),
    recipientFor(userId).catch(() => null),
    notificationPreferences(userId),
  ]);
  if (!rules.ok) return storeFailure(rules.reason);

  const on = preferences.exitWatchAlerts;
  return reply(200, {
    rules: rules.rules,
    notices: notices.ok ? (mint === null ? notices.notices : notices.notices.filter((notice) => notice.mint === mint)) : [],
    /* The same rule `send` applies (channelsFor with requested = true). */
    delivery: {
      bell: true,
      inbox: recipient?.hasApp === true,
      telegram: recipient !== null && recipient.chatId !== null && on,
      push: on && recipient !== null && recipient.devices.some((device) => device.disabled_at === null),
      exitWatchAlerts: on,
      telegramLinked: recipient !== null && recipient.chatId !== null,
    },
    limits: { rules: MAX_WATCH_RULES, intervalMinutes: WATCH_INTERVAL_MS / 60_000 },
    wallet: user.solanaAddress,
  });
}

export async function POST(request: Request): Promise<NextResponse> {
  const user = await getSessionUser(request);
  if (user === null) return reply(401, { error: "Sign in to watch a size.", code: "unauthorized" });
  if (user.userId === null) return profileUnavailable("Exit Watch alerts");
  if (user.solanaAddress === null) return reply(400, { error: "This account has no Solana wallet to read.", code: "no_wallet" });
  if (rateLimited(`exit-watch-rule:user:${user.privyDid}`, CREATES_PER_MINUTE)) {
    return reply(429, { error: "Too many changes. Try again in a minute.", code: "rate_limited" });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return reply(400, { error: "Expected a JSON object.", code: "invalid_body" });
  }
  const parsed = parseWatchRequest(body);
  if ("error" in parsed) return reply(400, { error: parsed.error, code: parsed.code });
  if (parsed.mint === USDC_MINT) return reply(400, { error: "This position is already USDC, the currency Exit Watch quotes into.", code: "already_usdc" });

  try {
    /* The session's own wallet, read now: a rule only for a size it can spend. */
    const position = await holdingPosition(user.solanaAddress, parsed.mint);
    if ("code" in position) return reply(position.code === "not_held" ? 404 : 400, { error: position.message, code: position.code });
    if (BigInt(parsed.amount) > BigInt(position.amount)) {
      return reply(400, { error: "That is more than this wallet can sell in one swap now.", code: "above_balance", available: position.amount });
    }

    const outputDecimals = await mintDecimals(USDC_MINT);
    const created = await createWatch(user.userId, {
      owner: user.solanaAddress,
      token: { mint: position.mint, native: position.native, symbol: position.symbol, verified: position.verified, decimals: position.decimals },
      outputMint: USDC_MINT,
      outputDecimals,
      amount: parsed.amount,
      maxShortfallBps: parsed.maxShortfallBps,
      balance: position.amount,
      balanceAt: position.balanceReadAt ?? new Date().toISOString(),
    });
    if (!created.ok) {
      if (created.reason === "duplicate") return reply(409, { error: "You already watch this exact size.", code: "duplicate", rule: created.existing ?? null });
      if (created.reason === "full") return reply(409, { error: `You can watch ${MAX_WATCH_RULES} sizes at most. Remove one to add another.`, code: "full" });
      return storeFailure(created.reason);
    }
    return reply(201, { rule: created.rule, rearmBps: rearmBps(created.rule.maxShortfallBps) });
  } catch (error: unknown) {
    if (error instanceof RpcUnconfiguredError) return reply(503, { error: "Solana is not configured on this server.", code: "rpc_unconfigured" });
    if (error instanceof PassportError) return reply(error.status === 503 ? 503 : 502, { error: error.message, code: "mint_unreadable" });
    return reply(502, { error: "The Solana network could not be read. Try again shortly.", code: "chain_unavailable" });
  }
}
