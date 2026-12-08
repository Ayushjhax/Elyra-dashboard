import "server-only";

import { checkDigest } from "@/lib/exitWatch/seal";
import type { ExitCheck, SavedCheck } from "@/lib/exitWatch/types";
import { serviceClient } from "@/lib/supabase/server";
import type { ExitWatchSnapshotRow } from "@/lib/supabase/types";

/* ---------------------------------------------------------------------------
   Saved exit checks (0038), one account's own. Server-only.

   Every query is scoped by user_id: the service-role client bypasses RLS,
   and nothing else would catch a missing filter. A check reaches `save`
   only after the route has held it to its seal (lib/exitWatch/seal.ts), so
   what is stored is the server's own result; the indexed columns are copied
   from that result here, never taken from a request. On the way out each
   row's digest is computed again from the stored result, and a row whose
   contents no longer match the digest its seal covered is left out and
   counted, never shown as a saved check.
--------------------------------------------------------------------------- */

/** How many checks one account keeps. Enough for a long history; a bound on what one account can store. */
export const MAX_SAVED_CHECKS = 500;
/** The most checks one history read returns. */
export const HISTORY_LIMIT = 20;

export type StoreFailure = "unconfigured" | "unavailable" | "full";

export type SaveOutcome = { ok: true; saved: SavedCheck; created: boolean } | { ok: false; reason: StoreFailure };

export type ListOutcome = { ok: true; checks: SavedCheck[]; unverified: number } | { ok: false; reason: Exclude<StoreFailure, "full"> };

export type DeleteOutcome = { ok: true; deleted: boolean } | { ok: false; reason: Exclude<StoreFailure, "full"> };

function missingTable(error: { code?: string }): boolean {
  return error.code === "42P01" || error.code === "PGRST205";
}

function failure(error: { code?: string }): "unconfigured" | "unavailable" {
  return missingTable(error) ? "unconfigured" : "unavailable";
}

type StoredRow = Pick<ExitWatchSnapshotRow, "id" | "chain" | "created_at" | "result_sha256" | "result">;

const COLUMNS = "id, chain, created_at, result_sha256, result";

function savedFrom(row: StoredRow): SavedCheck {
  return { id: row.id, chain: row.chain, savedAt: row.created_at, digest: row.result_sha256, check: row.result as unknown as ExitCheck };
}

/** Whether a stored row's contents still hash to the digest its seal covered. */
function intact(row: StoredRow): boolean {
  try {
    return checkDigest(row.result as unknown as ExitCheck) === row.result_sha256;
  } catch {
    return false;
  }
}

async function existing(userId: string, digest: string): Promise<{ row: StoredRow | null; error: { code?: string } | null }> {
  const { data, error } = await serviceClient()
    .from("exit_watch_snapshots")
    .select(COLUMNS)
    .eq("user_id", userId)
    .eq("result_sha256", digest)
    .maybeSingle();
  return { row: data, error };
}

/**
 * Saves a check whose seal the route has verified. The same check saved
 * again is the row already there (`created: false`), however the two
 * requests interleave: the table is unique on (user_id, result_sha256).
 */
export async function saveCheck(userId: string, check: ExitCheck, digest: string): Promise<SaveOutcome> {
  const prior = await existing(userId, digest);
  if (prior.error !== null) return { ok: false, reason: failure(prior.error) };
  if (prior.row !== null) return { ok: true, saved: savedFrom(prior.row), created: false };

  const { count, error: countError } = await serviceClient()
    .from("exit_watch_snapshots")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if (countError !== null) return { ok: false, reason: failure(countError) };
  if ((count ?? 0) >= MAX_SAVED_CHECKS) return { ok: false, reason: "full" };

  const { data, error } = await serviceClient()
    .from("exit_watch_snapshots")
    .insert({
      user_id: userId,
      chain: "solana",
      mint: check.position.mint,
      native: check.position.native,
      kind: check.position.kind,
      sample_id: check.position.kind === "sample" ? check.position.sampleId : null,
      output_mint: check.output.mint,
      output_decimals: check.output.decimals,
      checked_at: check.checkedAt,
      tolerance_bps: check.tolerance.bps,
      result: check as unknown as Record<string, unknown>,
      result_sha256: digest,
    })
    .select(COLUMNS)
    .single();
  if (error !== null) {
    /* Saved by a request that raced this one: that row is this check. */
    if (error.code === "23505") {
      const raced = await existing(userId, digest);
      if (raced.row !== null) return { ok: true, saved: savedFrom(raced.row), created: false };
    }
    return { ok: false, reason: failure(error) };
  }
  return { ok: true, saved: savedFrom(data), created: true };
}

/** One position's saved checks — same chain, mint and output — newest first. */
export async function listChecks(userId: string, scope: { mint: string; outputMint: string }, limit = HISTORY_LIMIT): Promise<ListOutcome> {
  const { data, error } = await serviceClient()
    .from("exit_watch_snapshots")
    .select(COLUMNS)
    .eq("user_id", userId)
    .eq("chain", "solana")
    .eq("mint", scope.mint)
    .eq("output_mint", scope.outputMint)
    .order("checked_at", { ascending: false })
    .limit(Math.min(Math.max(1, limit), HISTORY_LIMIT));
  if (error !== null) return { ok: false, reason: failure(error) };
  const rows = data ?? [];
  const kept = rows.filter(intact);
  return { ok: true, checks: kept.map(savedFrom), unverified: rows.length - kept.length };
}

/** Deletes one of this account's saved checks. `deleted: false` when it has no such check. */
export async function deleteCheck(userId: string, id: string): Promise<DeleteOutcome> {
  const { data, error } = await serviceClient()
    .from("exit_watch_snapshots")
    .delete()
    .eq("user_id", userId)
    .eq("id", id)
    .select("id");
  if (error !== null) return { ok: false, reason: failure(error) };
  return { ok: true, deleted: (data ?? []).length > 0 };
}
