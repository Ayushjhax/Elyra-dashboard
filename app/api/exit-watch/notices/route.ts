import { NextResponse } from "next/server";
import { getSessionUser, profileUnavailable } from "@/lib/auth/session";
import { countActive, listNotices } from "@/lib/exitWatch/watchStore";

/* ---------------------------------------------------------------------------
   GET /api/exit-watch/notices — the signed-in account's latest Exit Watch
   crossings, newest first, for the website's notification bell. Each notice
   carries the evidence it fired on and the route that opens its position.
   `active` is how many rules are on: the bell polls only while there is one.

   Before 0039 is applied there are none, said as `unconfigured`, so the bell
   stays quiet rather than showing an error.
--------------------------------------------------------------------------- */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(status: number, body: Record<string, unknown>): NextResponse {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}

export async function GET(request: Request): Promise<NextResponse> {
  const user = await getSessionUser(request);
  if (user === null) return reply(401, { error: "Sign in to see your Exit Watch alerts.", code: "unauthorized" });
  if (user.userId === null) return profileUnavailable("Exit Watch alerts");

  const [outcome, active] = await Promise.all([listNotices(user.userId), countActive(user.userId)]);
  if (!outcome.ok) {
    return outcome.reason === "unconfigured"
      ? reply(200, { notices: [], active: 0, unconfigured: true })
      : reply(503, { error: "Exit Watch alerts could not be reached. Try again shortly.", code: "unavailable" });
  }
  return reply(200, { notices: outcome.notices, active: active ?? 0 });
}
