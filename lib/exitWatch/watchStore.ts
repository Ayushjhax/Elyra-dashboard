import "server-only";

import {
  MAX_WATCH_RULES,
  NOTICE_LIMIT,
  watchRoute,
  type WatchEvidence,
  type WatchNotice,
  type WatchPatch,
  type WatchRule,
  type WatchToken,
} from "@/lib/exitWatch/watch";
import { serviceClient } from "@/lib/supabase/server";
import type { ExitWatchNoticeRow, ExitWatchRuleRow } from "@/lib/supabase/types";

/* ---------------------------------------------------------------------------
   Exit Watch alert rules and their notices (0039), one account's own.
   Server-only.

   Every query is scoped by user_id: the service-role client bypasses RLS,
   and nothing else would catch a missing filter. Another account's rule is
   answered exactly as a rule that does not exist. Every write bumps
   `revision` with a compare-and-set on the one read, so an edit and the
   scheduler's reading never interleave: whichever writes second finds the
   revision moved and does nothing (lib/exitWatch/watchRunner.ts).
--------------------------------------------------------------------------- */

export type WatchStoreFailure = "unconfigured" | "unavailable";

export const RULE_COLUMNS =
  "id, user_id, chain, owner, mint, native, symbol, verified, input_decimals, output_mint, output_decimals, amount, max_shortfall_bps, status, state, armed, shortfall_bps, valid_at, evidence, checked_at, outcome, outcome_detail, balance, balance_short, balance_at, next_due_at, revision, crossings, created_at, updated_at";

export const NOTICE_COLUMNS =
  "id, user_id, rule_id, crossing, chain, mint, native, symbol, verified, input_decimals, output_decimals, amount, max_shortfall_bps, state, shortfall_bps, previous_shortfall_bps, previous_valid_at, evidence, route, observed_at, created_at, delivered_at, channels";

export function missingTable(error: { code?: string }): boolean {
  return error.code === "42P01" || error.code === "PGRST205";
}

function failure(error: { code?: string }): WatchStoreFailure {
  return missingTable(error) ? "unconfigured" : "unavailable";
}

export function tokenOf(row: Pick<ExitWatchRuleRow, "mint" | "native" | "symbol" | "verified" | "input_decimals">): WatchToken {
  return { mint: row.mint, native: row.native, symbol: row.symbol, verified: row.verified, decimals: row.input_decimals };
}

export function ruleFrom(row: ExitWatchRuleRow): WatchRule {
  return {
    ...tokenOf(row),
    id: row.id,
    chain: row.chain,
    owner: row.owner,
    outputMint: row.output_mint,
    outputDecimals: row.output_decimals,
    amount: row.amount,
    maxShortfallBps: row.max_shortfall_bps,
    status: row.status,
    state: row.state,
    armed: row.armed,
    shortfallBps: row.shortfall_bps,
    validAt: row.valid_at,
    evidence: (row.evidence as unknown as WatchEvidence | null) ?? null,
    checkedAt: row.checked_at,
    outcome: row.outcome,
    outcomeDetail: row.outcome_detail,
    balance: row.balance,
    balanceShort: row.balance_short,
    balanceAt: row.balance_at,
    nextDueAt: row.next_due_at,
    createdAt: row.created_at,
    route: watchRoute(tokenOf(row)),
  };
}

export function noticeFrom(row: ExitWatchNoticeRow): WatchNotice {
  return {
    id: row.id,
    ruleId: row.rule_id,
    crossing: row.crossing,
    mint: row.mint,
    native: row.native,
    symbol: row.symbol,
    verified: row.verified,
    decimals: row.input_decimals,
    outputDecimals: row.output_decimals,
    amount: row.amount,
    maxShortfallBps: row.max_shortfall_bps,
    state: row.state,
    shortfallBps: row.shortfall_bps,
    previousShortfallBps: row.previous_shortfall_bps,
    previousValidAt: row.previous_valid_at,
    evidence: row.evidence as unknown as WatchEvidence,
    observedAt: row.observed_at,
    createdAt: row.created_at,
    route: row.route,
  };
}

export type ListRulesOutcome = { ok: true; rules: WatchRule[] } | { ok: false; reason: WatchStoreFailure };

/** The account's rules, newest first; one position's when `mint` is given (the quoted mint: wrapped SOL for SOL). */
export async function listWatches(userId: string, mint: string | null = null): Promise<ListRulesOutcome> {
  let query = serviceClient().from("exit_watch_rules").select(RULE_COLUMNS).eq("user_id", userId);
  if (mint !== null) query = query.eq("mint", mint);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(MAX_WATCH_RULES);
  if (error !== null) return { ok: false, reason: failure(error) };
  return { ok: true, rules: ((data ?? []) as ExitWatchRuleRow[]).map(ruleFrom) };
}

export type ListNoticesOutcome = { ok: true; notices: WatchNotice[] } | { ok: false; reason: WatchStoreFailure };

/** The account's latest crossings, newest first: what the bell shows. */
export async function listNotices(userId: string, limit: number = NOTICE_LIMIT): Promise<ListNoticesOutcome> {
  const { data, error } = await serviceClient()
    .from("exit_watch_notices")
    .select(NOTICE_COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error !== null) return { ok: false, reason: failure(error) };
  return { ok: true, notices: ((data ?? []) as ExitWatchNoticeRow[]).map(noticeFrom) };
}

/** How many of the account's rules are active: the bell polls only while there is one. Null when unread. */
export async function countActive(userId: string): Promise<number | null> {
  const { count, error } = await serviceClient().from("exit_watch_rules").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "active");
  return error !== null ? null : (count ?? 0);
}

/** One of the account's rules by id, or null. Another account's id reads as null. */
export async function readWatch(userId: string, id: string): Promise<{ ok: true; row: ExitWatchRuleRow | null } | { ok: false; reason: WatchStoreFailure }> {
  const { data, error } = await serviceClient().from("exit_watch_rules").select(RULE_COLUMNS).eq("user_id", userId).eq("id", id).maybeSingle();
  if (error !== null) return { ok: false, reason: failure(error) };
  return { ok: true, row: (data as ExitWatchRuleRow | null) ?? null };
}

/** A fresh baseline: the next valid reading only sets the state, and the rule is armed. */
const BASELINE = { state: "pending", armed: true, shortfall_bps: null, valid_at: null, evidence: null } as const;

export interface NewWatch {
  owner: string;
  token: WatchToken;
  outputMint: string;
  outputDecimals: number;
  amount: string;
  maxShortfallBps: number;
  /** What one swap from the wallet could spend when the rule was made, read by the route. */
  balance: string;
  balanceAt: string;
}

export type CreateOutcome =
  | { ok: true; rule: WatchRule }
  | { ok: false; reason: WatchStoreFailure | "full" | "duplicate"; existing?: WatchRule };

/**
 * A new rule, due at once so the next tick takes its first reading. The
 * table is unique on (user, chain, mint, output, amount): the same size
 * watched twice is the rule already there.
 */
export async function createWatch(userId: string, input: NewWatch): Promise<CreateOutcome> {
  const db = serviceClient();
  const { count, error: countError } = await db.from("exit_watch_rules").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if (countError !== null) return { ok: false, reason: failure(countError) };
  if ((count ?? 0) >= MAX_WATCH_RULES) return { ok: false, reason: "full" };

  const now = new Date().toISOString();
  const { data, error } = await db
    .from("exit_watch_rules")
    .insert({
      user_id: userId,
      owner: input.owner,
      mint: input.token.mint,
      native: input.token.native,
      symbol: input.token.verified ? input.token.symbol : null,
      verified: input.token.verified,
      input_decimals: input.token.decimals,
      output_mint: input.outputMint,
      output_decimals: input.outputDecimals,
      amount: input.amount,
      max_shortfall_bps: input.maxShortfallBps,
      /* The starting state, said rather than left to column defaults. */
      chain: "solana",
      status: "active",
      ...BASELINE,
      checked_at: null,
      outcome: null,
      outcome_detail: null,
      revision: 0,
      crossings: 0,
      balance: input.balance,
      balance_short: false,
      balance_at: input.balanceAt,
      next_due_at: now,
      updated_at: now,
    })
    .select(RULE_COLUMNS)
    .single();

  if (error !== null) {
    if (error.code === "23505") {
      const { data: prior } = await db
        .from("exit_watch_rules")
        .select(RULE_COLUMNS)
        .eq("user_id", userId)
        .eq("mint", input.token.mint)
        .eq("output_mint", input.outputMint)
        .eq("amount", input.amount)
        .maybeSingle();
      return { ok: false, reason: "duplicate", existing: prior === null ? undefined : ruleFrom(prior as ExitWatchRuleRow) };
    }
    return { ok: false, reason: failure(error) };
  }
  return { ok: true, rule: ruleFrom(data as ExitWatchRuleRow) };
}


/**
 * The columns a patch writes, from the row it was read against. Resuming,
 * resizing and a new limit each start from a fresh baseline: a reading taken
 * before the change — or a crossing that happened while paused — says
 * nothing about the rule as it now stands, so it can never fire one.
 */
export function patchColumns(row: ExitWatchRuleRow, patch: WatchPatch, now: string, balance: { units: string; at: string } | null): Partial<ExitWatchRuleRow> {
  const base = { revision: row.revision + 1, updated_at: now };
  switch (patch.action) {
    case "pause":
      return { ...base, status: "paused" };
    case "resume":
      return { ...base, ...BASELINE, status: "active", next_due_at: now, outcome: null, outcome_detail: null };
    case "limit":
      return { ...base, ...BASELINE, max_shortfall_bps: patch.maxShortfallBps, next_due_at: now };
    case "resize":
      return {
        ...base,
        ...BASELINE,
        amount: patch.amount,
        next_due_at: now,
        outcome: null,
        outcome_detail: null,
        balance: balance?.units ?? row.balance,
        balance_at: balance?.at ?? row.balance_at,
        balance_short: false,
      };
  }
}

export type PatchOutcome =
  | { ok: true; rule: WatchRule }
  | { ok: false; reason: WatchStoreFailure | "not_found" | "conflict" | "duplicate" };

/** Writes a patch only if the rule is still at the revision it was read at. */
export async function writePatch(userId: string, row: ExitWatchRuleRow, columns: Partial<ExitWatchRuleRow>): Promise<PatchOutcome> {
  const { data, error } = await serviceClient()
    .from("exit_watch_rules")
    .update(columns)
    .eq("user_id", userId)
    .eq("id", row.id)
    .eq("revision", row.revision)
    .select(RULE_COLUMNS);
  if (error !== null) return { ok: false, reason: error.code === "23505" ? "duplicate" : failure(error) };
  const written = (data ?? []) as ExitWatchRuleRow[];
  if (written.length === 0) return { ok: false, reason: "conflict" };
  return { ok: true, rule: ruleFrom(written[0] as ExitWatchRuleRow) };
}

export type DeleteWatchOutcome = { ok: true; deleted: boolean } | { ok: false; reason: WatchStoreFailure };

/** Removes one of the account's rules. Its notices stay, with no rule to point back to. */
export async function deleteWatch(userId: string, id: string): Promise<DeleteWatchOutcome> {
  const { data, error } = await serviceClient().from("exit_watch_rules").delete().eq("user_id", userId).eq("id", id).select("id");
  if (error !== null) return { ok: false, reason: failure(error) };
  return { ok: true, deleted: (data ?? []).length > 0 };
}
