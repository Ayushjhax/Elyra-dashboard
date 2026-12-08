import { NextResponse } from "next/server";
import { cronAuthorised } from "@/lib/notifications/cron";
import { runArena } from "@/lib/arena/engine";
import { runDeskTick } from "@/lib/desk/tick";
import { runAutotrade } from "@/lib/autotrade/engine";
import { runCopy } from "@/lib/copy/engine";
import { runEvents } from "@/lib/events/engine";
import { runExitWatchReceipts } from "@/lib/exitWatch/receiptServer";
import { runExitWatchAlerts } from "@/lib/exitWatch/watchRunner";
import { runFunds } from "@/lib/funds/run";
import { runInsiderScan } from "@/lib/insider/server";
import { deliverNotifications } from "@/lib/notifications/deliver";
import { runRails } from "@/lib/rails/run";
import { runScoutTick } from "@/lib/scout/engine";

/* ---------------------------------------------------------------------------
   The delivery pass, as a scheduled endpoint — every channel at once: the
   website's Telegram chats, and the Android app's inbox and push.

   Called every five minutes by the Supabase scheduler (Vercel's Hobby plan
   only runs its own crons daily — see supabase/SCHEDULER.md), and once a day
   by vercel.json as a fallback. A second call in the same window finds every
   event already claimed and sends nothing.
--------------------------------------------------------------------------- */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/* A pass over every recipient is not a sub-second job. */
export const maxDuration = 300;

export async function GET(request: Request): Promise<Response> {
  /* No body on a rejection: nothing to learn from probing this endpoint. */
  if (!cronAuthorised(request)) return new NextResponse(null, { status: 401 });

  /* ?dryRun=1 — for the smoke test (scripts/smoke.ts): the secret was
     accepted and the route is deployed, and nothing is claimed or sent.
     Says which channels this deployment could deliver to, as booleans. */
  if (new URL(request.url).searchParams.get("dryRun") === "1") {
    return NextResponse.json(
      {
        dryRun: true,
        authorised: true,
        channels: {
          push: true,
          pushAccessToken: (process.env.EXPO_ACCESS_TOKEN?.trim() ?? "") !== "",
          telegram: (process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "") !== "",
        },
      },
      { headers: { "cache-control": "no-store" } },
    );
  }

  /* Trading automation first (lib/autotrade/engine.ts), so an entry or an
     exit it records reaches the person in this same pass. Its failure never
     holds up delivery. */
  const automation = await runAutotrade().catch((error: unknown) => ({
    error: error instanceof Error ? error.message : "Automation pass failed.",
  }));
  /* Then copy trading (lib/copy/engine.ts): a leader's entry or exit from
     the pass just run is copied to its followers in this same tick. */
  const copy = await runCopy().catch((error: unknown) => ({
    error: error instanceof Error ? error.message : "Copy pass failed.",
  }));
  /* Then the AI funds (lib/funds/run.ts), right after the trades they hold
     have had their exits recorded: each fund marked to market, its daily
     NAV sealed, halted at its drawdown limit, wound down when asked. */
  const funds = await runFunds().catch((error: unknown) => ({
    error: error instanceof Error ? error.message : "Funds pass failed.",
  }));
  /* Then Arena (lib/arena/engine.ts): reviews of trades that just closed,
     calls that came due, and their cards — capped per run. */
  const arena = await runArena().catch((error: unknown) => ({
    error: error instanceof Error ? error.message : "Arena pass failed.",
  }));
  /* Then the events feed (lib/events/engine.ts): Elyra's AI posts a new
     hack, a large move or "on this day" — only when there is one. */
  const events = await runEvents().catch((error: unknown) => ({
    error: error instanceof Error ? error.message : "Events pass failed.",
  }));
  /* Then the Desk (lib/desk/tick.ts): its calls that came due are
     settled on Hyperliquid's close and every forecast in them scored. */
  const desk = await runDeskTick().catch((error: unknown) => ({
    error: error instanceof Error ? error.message : "Desk pass failed.",
  }));

  /* Then the agent rails (lib/rails/run.ts): lapse intents nobody answered,
     and settle open payment requests from the chain. */
  const rails = await runRails().catch((error: unknown) => ({
    error: error instanceof Error ? error.message : "Rails pass failed.",
  }));

  /* Then insider watch (lib/insider/server.ts): fresh Hyperliquid wallets
     whose first trade is big, recorded once each. Its notifications are the
     website's bell, read from those records — nothing is sent from here. */
  const insider = await runInsiderScan().catch((error: unknown) => ({
    error: error instanceof Error ? error.message : "Insider scan failed.",
  }));

  /* Then Scout's auto-buys (lib/scout/engine.ts): a smart-money flow or an
     exchange's own listing announcement opens a trade for a rule that wants
     it, through the same order path as the chart ticket, so the notice
     reaches the person in this pass. Nothing is read unless a rule is on. */
  const scout = await runScoutTick().catch((error: unknown) => ({
    error: error instanceof Error ? error.message : "Scout pass failed.",
  }));

  /* Then Exit Watch alerts (lib/exitWatch/watchRunner.ts): the watched
     sizes that are due, a bounded batch, each re-quoted once — a crossing of
     the person's limit becomes one notice, in the bell and sent from here.
     It reads and tells; nothing in it trades. */
  const exitWatch = await runExitWatchAlerts().catch((error: unknown) => ({
    error: error instanceof Error ? error.message : "Exit Watch pass failed.",
  }));

  /* Then Exit Watch receipts (lib/exitWatch/receiptServer.ts): sales sent in
     the last day that nobody has opened since, a few per pass, each read
     once from the chain and settled the same way a person's own look does.
     It reads; nothing in it trades. */
  const exitWatchReceipts = await runExitWatchReceipts().catch((error: unknown) => ({
    error: error instanceof Error ? error.message : "Exit Watch receipt pass failed.",
  }));

  const report = await deliverNotifications();
  return NextResponse.json(
    { ...report, automation, copy, funds, arena, events, desk, rails, insider, scout, exitWatch, exitWatchReceipts },
    { headers: { "cache-control": "no-store" } },
  );
}

/** Same work, for schedulers that only issue POSTs. */
export async function POST(request: Request): Promise<Response> {
  return GET(request);
}