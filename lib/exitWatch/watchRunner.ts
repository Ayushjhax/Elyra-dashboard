import "server-only";

import { holdingPosition, liveDeps, outcomeOf, readReference, type CheckDeps } from "@/lib/exitWatch/check";
import { evaluate } from "@/lib/exitWatch/engine";
import {
  decideWatch,
  noticeMessage,
  readingOf,
  WATCH_BATCH,
  WATCH_INTERVAL_MS,
  WATCH_RETRY_MS,
  watchRoute,
  type WatchOutcome,
  type WatchReading,
} from "@/lib/exitWatch/watch";
import { missingTable, NOTICE_COLUMNS, noticeFrom, RULE_COLUMNS, tokenOf } from "@/lib/exitWatch/watchStore";
import { anyChannel, channelsFor, recipientFor, send, type Channels, type Outgoing } from "@/lib/notifications/deliver";
import { notificationPreferences } from "@/lib/notifications/preferences";
import { referralBaseUrl } from "@/lib/referrals/url";
import { readHolding, type Holding } from "@/lib/solana/holdings";
import { serviceClient } from "@/lib/supabase/server";
import type { ExitWatchNoticeRow, ExitWatchRuleRow } from "@/lib/supabase/types";

/* ---------------------------------------------------------------------------
   The Exit Watch alert pass, run on the five-minute tick
   (app/api/notifications/deliver/route.ts) after Scout and before delivery.
   It reads, quotes and tells. It never trades, builds a transaction or asks
   a wallet for anything.

   Only due rules are read, soonest first, WATCH_BATCH at most, two at a time,
   inside a time budget. Each rule is CLAIMED before any provider is asked:
   an update that bumps `revision` and pushes `next_due_at` out by
   WATCH_RETRY_MS, conditional on the revision just read and the rule still
   active. A parallel or repeated pass finds the revision moved and skips it,
   and a pass that dies mid-rule leaves it due again in five minutes.

   A rule's reading is then, in order:
   1. The wallet's balance (Solana RPC) — what one swap could spend. Below the
      watched size, the rule is marked short and not quoted; unread, nothing
      is quoted either. Neither touches the valid state.
   2. CoinGecko's price for the token and USDC, and Jupiter's quote for the
      exact amount, under one timeout. A stale, missing or failed read is
      recorded as the last attempt only (`readingOf`).
   3. A valid reading is decided against the previous valid one
      (`decideWatch`). On a crossing the notice is written FIRST, unique on
      (rule_id, crossing), then the rule's state; a duplicate notice is never
      sent again, and a notice that could not be written leaves the state
      untouched so the next pass decides again.
   Every write after the claim is conditional on the claimed revision, so a
   pause, a resize or a removal made mid-pass wins and the reading is
   dropped.

   Delivery: the website's bell reads the notice rows, so every crossing is
   shown there. The same notice goes through `send` (lib/notifications/
   deliver.ts) with `channelsFor(…, exitWatchAlerts, requested = true)`: the
   app's inbox always (the person asked for this alert), Telegram and push
   when Exit Watch alerts are on in their notification settings.
--------------------------------------------------------------------------- */

export interface WatchReport {
  /** Active rules that were due. */
  due: number;
  /** Claimed and read by this pass. */
  evaluated: number;
  /** Due, but claimed by another pass first. */
  skipped: number;
  valid: number;
  /** Stale, missing or failed reads: the valid state was left alone. */
  unreadable: number;
  /** Wallet below the watched size. */
  short: number;
  fired: number;
  /** A crossing whose notice already existed. Not sent again. */
  duplicates: number;
  /** Notices that reached at least one channel beyond the bell. */
  notified: number;
  notes: string[];
}

export interface NotifyResult {
  channels: Channels;
  sent: boolean;
  errors: number;
}

export interface WatchDeps {
  check: CheckDeps;
  readHolding: (owner: string, mint: string) => Promise<Holding | null>;
  /** Sends one claimed notice beyond the bell. */
  notify: (userId: string, message: Outgoing) => Promise<NotifyResult>;
  /** The website's public origin, for the link in a message. */
  siteUrl: string;
  /** Balance, price and quote for one rule must answer within this. */
  ruleTimeoutMs: number;
  /** No new rule is claimed after this long into the pass. */
  budgetMs: number;
}

async function liveNotify(userId: string, message: Outgoing): Promise<NotifyResult> {
  const [recipient, preferences] = await Promise.all([recipientFor(userId), notificationPreferences(userId)]);
  const channels = channelsFor(recipient, preferences.exitWatchAlerts, true);
  const delivery = { scanned: 0, sent: 0, skipped: 0, errors: 0 };
  if (anyChannel(channels)) await send(recipient, channels, message, delivery);
  return { channels, sent: delivery.sent > 0, errors: delivery.errors };
}

export const liveWatchDeps: WatchDeps = {
  check: liveDeps,
  readHolding,
  notify: liveNotify,
  /* The durable public origin (not APP_URL, a development tunnel here): a
     link in a Telegram message must still open next week. */
  siteUrl: referralBaseUrl(),
  ruleTimeoutMs: 20_000,
  budgetMs: 90_000,
};

class WatchTimeout extends Error {}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new WatchTimeout("timed out")), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

type RuleRead =
  | { kind: "short"; balance: { units: string; at: string } }
  | { kind: "balance_unknown" }
  /** Timed out or threw: nothing about the rule is known beyond what it already says. */
  | { kind: "failed"; detail: string }
  | { kind: "reading"; reading: WatchReading; balance: { units: string; at: string } };

/** The balance, then (if it covers the size) the price and the quote. Providers only; no writes. */
async function readRule(row: ExitWatchRuleRow, deps: WatchDeps): Promise<RuleRead> {
  let balance: { units: string; at: string };
  try {
    const position = await holdingPosition(row.owner, row.native ? "SOL" : row.mint, {
      read: deps.readHolding,
      describe: async () => ({ symbol: row.symbol, name: null, verified: row.verified }),
    });
    balance = { units: "code" in position ? "0" : position.amount, at: new Date(deps.check.now()).toISOString() };
  } catch {
    return { kind: "balance_unknown" };
  }
  if (BigInt(balance.units) < BigInt(row.amount)) return { kind: "short", balance };

  const [reference, quoted] = await Promise.all([
    readReference(row.mint, deps.check),
    deps.check.quote({ inputMint: row.mint, outputMint: row.output_mint, amount: row.amount }),
  ]);
  const { steps } = evaluate({
    sizes: [{ percents: [100], amount: BigInt(row.amount) }],
    outcomes: new Map([[row.amount, outcomeOf(quoted)]]),
    inputDecimals: row.input_decimals,
    outputDecimals: row.output_decimals,
    reference: reference.input,
    tolerance: { n: BigInt(row.max_shortfall_bps), s: 0 },
  });
  const now = deps.check.now();
  const step = steps[0];
  if (step === undefined) throw new Error("The engine returned no step.");
  return { kind: "reading", reading: readingOf({ step, reference: reference.reference, checkedAt: new Date(now).toISOString(), now }), balance };
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

/** One pass over the due rules. Never throws for one rule's failure; the tick reports what happened. */
export async function runExitWatchAlerts(deps: WatchDeps = liveWatchDeps): Promise<WatchReport> {
  const report: WatchReport = { due: 0, evaluated: 0, skipped: 0, valid: 0, unreadable: 0, short: 0, fired: 0, duplicates: 0, notified: 0, notes: [] };
  const db = serviceClient();
  const started = deps.check.now();

  const { data, error } = await db
    .from("exit_watch_rules")
    .select(RULE_COLUMNS)
    .eq("status", "active")
    .lt("next_due_at", iso(started))
    .order("next_due_at", { ascending: true })
    .limit(WATCH_BATCH);
  if (error !== null) {
    /* Before 0039 there is nothing to watch; the tick carries on. */
    report.notes.push(missingTable(error) ? "exit_watch_rules is not set up on this database" : `could not read due rules (${error.code ?? "error"})`);
    return report;
  }
  const rows = (data ?? []) as ExitWatchRuleRow[];
  report.due = rows.length;

  /* Rules are taken one at a time from the front of the list, two lanes at once. */
  let next = 0;
  const lane = async (): Promise<void> => {
    while (next < rows.length) {
      const row = rows[next] as ExitWatchRuleRow;
      next += 1;
      if (deps.check.now() - started > deps.budgetMs) {
        report.notes.push("time budget reached; the rest stay due");
        return;
      }
      await evaluateRule(row, deps, report).catch((failure: unknown) => {
        report.notes.push(`rule ${row.id}: ${failure instanceof Error ? failure.message : "failed"}`);
      });
    }
  };
  await Promise.all([lane(), lane()]);
  return report;
}

async function evaluateRule(row: ExitWatchRuleRow, deps: WatchDeps, report: WatchReport): Promise<void> {
  const db = serviceClient();
  const claimedAt = deps.check.now();
  const claimed = row.revision + 1;

  /* The claim: one pass per rule per due slot. */
  const { data: won, error: claimError } = await db
    .from("exit_watch_rules")
    .update({ revision: claimed, next_due_at: iso(claimedAt + WATCH_RETRY_MS), updated_at: iso(claimedAt) })
    .eq("id", row.id)
    .eq("revision", row.revision)
    .eq("status", "active")
    .select("id");
  if (claimError !== null) {
    report.notes.push(`rule ${row.id}: could not claim (${claimError.code ?? "error"})`);
    return;
  }
  if ((won ?? []).length === 0) {
    report.skipped += 1;
    return;
  }
  report.evaluated += 1;

  let read: RuleRead;
  try {
    read = await withTimeout(readRule(row, deps), deps.ruleTimeoutMs);
  } catch (failure: unknown) {
    read = { kind: "failed", detail: failure instanceof WatchTimeout ? "The balance, price or quote did not answer in time." : "The re-quote failed." };
  }

  const now = deps.check.now();
  const write = async (columns: Partial<ExitWatchRuleRow>): Promise<boolean> => {
    const { data: written, error } = await db
      .from("exit_watch_rules")
      .update({ ...columns, revision: claimed + 1, updated_at: iso(now) })
      .eq("id", row.id)
      .eq("revision", claimed)
      .select("id");
    if (error !== null) {
      report.notes.push(`rule ${row.id}: could not record (${error.code ?? "error"})`);
      return false;
    }
    if ((written ?? []).length === 0) {
      report.notes.push(`rule ${row.id}: changed while it was read; reading dropped`);
      return false;
    }
    return true;
  };
  const attempt = (outcome: WatchOutcome, detail: string | null) => ({ checked_at: iso(now), outcome, outcome_detail: detail === null ? null : detail.slice(0, 300) });

  if (read.kind === "failed") {
    report.unreadable += 1;
    await write({ ...attempt("quote_error", read.detail), next_due_at: iso(now + WATCH_RETRY_MS) });
    return;
  }
  if (read.kind === "balance_unknown") {
    report.unreadable += 1;
    await write({ ...attempt("balance_unknown", "The wallet's balance could not be read."), next_due_at: iso(now + WATCH_RETRY_MS) });
    return;
  }
  const balance = { balance: read.balance.units, balance_at: read.balance.at };
  if (read.kind === "short") {
    report.short += 1;
    await write({ ...attempt("balance_short", null), ...balance, balance_short: true, next_due_at: iso(now + WATCH_INTERVAL_MS) });
    return;
  }

  const { reading } = read;
  if (!reading.valid) {
    report.unreadable += 1;
    await write({ ...attempt(reading.outcome, reading.detail), ...balance, balance_short: false, next_due_at: iso(now + WATCH_RETRY_MS) });
    return;
  }

  report.valid += 1;
  const decision = decideWatch({ state: row.state, armed: row.armed }, reading, row.max_shortfall_bps);
  const crossing = row.crossings + 1;
  let notice: ExitWatchNoticeRow | null = null;

  if (decision.fire && decision.state !== "within") {
    const { data: inserted, error } = await db
      .from("exit_watch_notices")
      .insert({
        user_id: row.user_id,
        rule_id: row.id,
        crossing,
        mint: row.mint,
        native: row.native,
        symbol: row.symbol,
        verified: row.verified,
        input_decimals: row.input_decimals,
        output_decimals: row.output_decimals,
        amount: row.amount,
        max_shortfall_bps: row.max_shortfall_bps,
        state: decision.state,
        shortfall_bps: reading.shortfallBps,
        previous_shortfall_bps: row.shortfall_bps,
        previous_valid_at: row.valid_at,
        evidence: reading.evidence as unknown as Record<string, unknown>,
        route: watchRoute(tokenOf(row)),
        observed_at: reading.evidence.checkedAt,
      })
      .select(NOTICE_COLUMNS)
      .single();
    if (error !== null && error.code !== "23505") {
      /* Not written, so not decided: the state stays, and the claim's lease
         brings the rule back in five minutes to decide again. */
      report.notes.push(`rule ${row.id}: notice not written (${error.code ?? "error"})`);
      return;
    }
    if (error !== null) report.duplicates += 1;
    else notice = inserted as ExitWatchNoticeRow;
  }

  const recorded = await write({
    ...attempt("valid", null),
    ...balance,
    balance_short: false,
    state: decision.state,
    armed: decision.armed,
    shortfall_bps: reading.shortfallBps,
    valid_at: reading.evidence.checkedAt,
    evidence: reading.evidence as unknown as Record<string, unknown>,
    crossings: decision.fire ? crossing : row.crossings,
    next_due_at: iso(now + WATCH_INTERVAL_MS),
  });
  if (!decision.fire || notice === null) return;
  report.fired += 1;
  if (!recorded) report.notes.push(`rule ${row.id}: notice ${crossing} written; its state will be recorded on the next pass`);

  /* Beyond the bell. A failed channel is reported, never retried into a duplicate. */
  const view = noticeFrom(notice);
  const words = noticeMessage(view, deps.siteUrl);
  const sent = await deps.notify(row.user_id, { kind: "exit_watch", title: words.title, lines: words.lines, route: view.route }).catch(() => null);
  if (sent === null) {
    report.notes.push(`notice ${notice.id}: could not be sent beyond the bell`);
    return;
  }
  if (sent.sent) report.notified += 1;
  await db
    .from("exit_watch_notices")
    .update({ delivered_at: sent.sent ? iso(deps.check.now()) : null, channels: { bell: true, ...sent.channels, errors: sent.errors } })
    .eq("id", notice.id)
    .eq("user_id", row.user_id);
}
