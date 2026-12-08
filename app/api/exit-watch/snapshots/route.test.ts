import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "@/lib/test/supabase-fake";

/* Saving and reading Exit Watch history end to end on the server: the real
   seal, the real store, a fake database. What is refused, what one account
   can see, and that the same check is one row however often it is saved. */

const state = vi.hoisted(() => {
  process.env.CREDENTIALS_ENC_KEY = "ab".repeat(32);
  return { db: null as unknown as FakeSupabase, user: null as null | { privyDid: string; userId: string | null; solanaAddress: string | null } };
});

vi.mock("@/lib/supabase/server", () => ({ serviceClient: () => state.db }));
vi.mock("@/lib/auth/session", async () => {
  const { NextResponse } = await import("next/server");
  return {
    getSessionUser: async () => state.user,
    profileUnavailable: () => NextResponse.json({ error: "unavailable", unconfigured: true }, { status: 503 }),
  };
});
vi.mock("@/lib/exitWatch/check", () => ({ USDC_MINT: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" }));

import { DELETE } from "@/app/api/exit-watch/snapshots/[id]/route";
import { GET, POST } from "@/app/api/exit-watch/snapshots/route";
import { FIXTURE_MINT, FIXTURE_USDC, fixtureCheck } from "@/lib/exitWatch/__fixtures__/check";
import { checkDigest, SEAL_TTL_MS, sealCheck } from "@/lib/exitWatch/seal";
import { MAX_SAVED_CHECKS } from "@/lib/exitWatch/snapshots";
import type { ExitCheck } from "@/lib/exitWatch/types";

const A = { privyDid: "did:privy:a", userId: "user-a", solanaAddress: null };
const B = { privyDid: "did:privy:b", userId: "user-b", solanaAddress: null };
const OTHER_MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

const save = (body: unknown) => POST(new Request("http://localhost/api/exit-watch/snapshots", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const list = (query: string) => GET(new Request(`http://localhost/api/exit-watch/snapshots?${query}`));
const remove = (id: string) => DELETE(new Request(`http://localhost/api/exit-watch/snapshots/${id}`, { method: "DELETE" }), { params: Promise.resolve({ id }) });

/** A check just computed, as the check route would hand it to `userId`. */
function issued(userId: string, over: Partial<ExitCheck> = {}): { check: ExitCheck; seal: string } {
  const check = fixtureCheck({ checkedAt: new Date(Date.now() - 1_000).toISOString(), ...over });
  return { check, seal: sealCheck(userId, check) };
}

beforeEach(() => {
  state.db = new FakeSupabase();
  state.user = A;
});

describe("saving a check", () => {
  it("needs a signed-in account with a profile", async () => {
    state.user = null;
    expect((await save(issued("user-a"))).status).toBe(401);
    expect((await list(`mint=${FIXTURE_MINT}`)).status).toBe(401);
    state.user = { ...A, userId: null };
    expect((await save(issued("user-a"))).status).toBe(503);
    expect(state.db.rows("exit_watch_snapshots")).toHaveLength(0);
  });

  it("stores the server's own result once, with its columns taken from the result", async () => {
    const body = issued("user-a");
    const first = await save(body);
    expect(first.status).toBe(201);
    expect(await first.json()).toMatchObject({ created: true, saved: { digest: checkDigest(body.check), checkedAt: body.check.checkedAt } });

    /* The whole response sent back, seal and all, is the same check: one row. */
    const again = await save({ check: { ...body.check, seal: body.seal }, seal: body.seal });
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ created: false });

    const rows = state.db.rows("exit_watch_snapshots");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      user_id: "user-a",
      chain: "solana",
      mint: FIXTURE_MINT,
      kind: "sample",
      sample_id: "wif",
      output_mint: FIXTURE_USDC,
      output_decimals: 6,
      checked_at: body.check.checkedAt,
      tolerance_bps: "100",
      result_sha256: checkDigest(body.check),
    });
    expect(rows[0]?.result).toEqual(body.check);
  });

  it("refuses an edited result, another account's seal, an old check and anything that is not a check", async () => {
    const body = issued("user-a");
    const edited = structuredClone(body.check);
    edited.steps[1]!.quote!.outAmount = "1";
    expect((await save({ check: edited, seal: body.seal })).status).toBe(403);
    expect((await save(issued("user-b"))).status).toBe(403);
    expect((await save({ check: body.check })).status).toBe(403);

    const old = fixtureCheck({ checkedAt: new Date(Date.now() - SEAL_TTL_MS - 60_000).toISOString() });
    const stale = await save({ check: old, seal: sealCheck("user-a", old) });
    expect(stale.status).toBe(400);
    expect(((await stale.json()) as { code: string }).code).toBe("expired");

    for (const bad of ["{", "[]", { check: { kind: "round_trip" }, seal: body.seal }, { check: { ...body.check, steps: [{ amount: "-1" }] }, seal: body.seal }]) {
      expect((await save(bad)).status).toBe(400);
    }
    expect((await save("x".repeat(210_000))).status).toBe(413);
    expect(state.db.rows("exit_watch_snapshots")).toHaveLength(0);
  });

  it("stops at the account's limit", async () => {
    state.db.seed(
      "exit_watch_snapshots",
      Array.from({ length: MAX_SAVED_CHECKS }, (_, index) => ({ id: `row-${index}`, user_id: "user-a", result_sha256: index.toString(16).padStart(64, "0") })),
    );
    const full = await save(issued("user-a"));
    expect(full.status).toBe(409);
    expect(((await full.json()) as { code: string }).code).toBe("history_full");
    /* Another account is not affected. */
    state.user = B;
    expect((await save(issued("user-b"))).status).toBe(201);
  });

  it("says when the table is not there yet", async () => {
    state.db.failRead("exit_watch_snapshots", "id, chain, created_at, result_sha256, result", { message: "relation does not exist", code: "PGRST205" });
    const response = await save(issued("user-a"));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "unconfigured", unconfigured: true });
  });
});

describe("reading and deleting history", () => {
  it("lists one position's checks for this account only, newest first, leaving out a row that no longer matches its digest", async () => {
    const early = issued("user-a", { checkedAt: new Date(Date.now() - 120_000).toISOString() });
    const late = issued("user-a");
    const elsewhere = issued("user-a", { position: { ...fixtureCheck().position, mint: OTHER_MINT } });
    for (const body of [early, late, elsewhere]) expect((await save(body)).status).toBe(201);
    state.user = B;
    expect((await save(issued("user-b"))).status).toBe(201);

    state.user = A;
    const read = await list(`mint=${FIXTURE_MINT}`);
    expect(read.status).toBe(200);
    const { checks, unverified } = (await read.json()) as { checks: Array<{ digest: string; check: ExitCheck }>; unverified: number };
    expect(checks.map((saved) => saved.digest)).toEqual([checkDigest(late.check), checkDigest(early.check)]);
    expect(unverified).toBe(0);

    /* A stored figure changed behind the server's back is not shown as a saved check. */
    const row = state.db.rows("exit_watch_snapshots").find((entry) => entry.result_sha256 === checkDigest(early.check))!;
    (row.result as ExitCheck).steps[0]!.quote!.outAmount = "1";
    const after = (await (await list(`mint=${FIXTURE_MINT}`)).json()) as { checks: unknown[]; unverified: number };
    expect(after).toMatchObject({ unverified: 1 });
    expect(after.checks).toHaveLength(1);

    expect((await list("mint=nope")).status).toBe(400);
  });

  it("deletes only this account's own check", async () => {
    const saved = (await (await save(issued("user-a"))).json()) as { saved: { id: string } };
    state.user = B;
    expect((await remove(saved.saved.id)).status).toBe(404);
    state.user = A;
    expect((await remove("not-a-uuid")).status).toBe(404);
    expect((await remove(saved.saved.id)).status).toBe(200);
    expect(state.db.rows("exit_watch_snapshots")).toHaveLength(0);
  });
});
