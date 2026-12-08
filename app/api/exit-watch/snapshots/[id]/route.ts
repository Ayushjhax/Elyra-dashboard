import { NextResponse } from "next/server";
import { getSessionUser, profileUnavailable } from "@/lib/auth/session";
import { deleteCheck } from "@/lib/exitWatch/snapshots";

/* ---------------------------------------------------------------------------
   DELETE /api/exit-watch/snapshots/<id> — removes one of the signed-in
   account's saved checks. Scoped by account: another account's id is
   answered exactly as an id that does not exist.
--------------------------------------------------------------------------- */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function reply(status: number, body: Record<string, unknown>): NextResponse {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const user = await getSessionUser(request);
  if (user === null) return reply(401, { error: "Sign in to manage your saved checks.", code: "unauthorized" });
  if (user.userId === null) return profileUnavailable("Exit Watch history");

  const { id } = await context.params;
  if (!UUID.test(id)) return reply(404, { error: "There is no saved check by that id.", code: "not_found" });

  const outcome = await deleteCheck(user.userId, id);
  if (!outcome.ok) {
    return outcome.reason === "unconfigured"
      ? reply(503, { error: "Saved checks are not set up on this server yet.", code: "unconfigured", unconfigured: true })
      : reply(503, { error: "Saved checks could not be reached. Try again shortly.", code: "unavailable" });
  }
  if (!outcome.deleted) return reply(404, { error: "There is no saved check by that id.", code: "not_found" });
  return reply(200, { deleted: id });
}
