"use client";

import { useState } from "react";
import { BellRing, Pause, Play, RefreshCw, Trash2 } from "lucide-react";
import { InfoTip } from "@/components/shell/RouteDrawer";
import { Button } from "@/components/ui/Button";
import { COINGECKO_API_URL, GECKOTERMINAL_URL, JUPITER_URL, SourceLine } from "@/components/exitWatch/parts";
import { formatBps, formatSignedBps, formatTokenAmount, sharesLabel } from "@/lib/exitWatch/present";
import type { ExitCheck, ExitStep } from "@/lib/exitWatch/types";
import { useWatches, type WatchDelivery, type WatchResult } from "@/lib/exitWatch/useWatches";
import { MAX_SHORTFALL_BPS, MIN_SHORTFALL_BPS, parseLimit, rearmBps, watchAmount, watchLabel, type WatchNotice, type WatchOutcome, type WatchRule } from "@/lib/exitWatch/watch";
import { formatRelativeTime, formatTimestamp } from "@/lib/format";
import { useT } from "@/lib/i18n/client";
import { msg } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   Watch this size — on a finished check of the person's own holding.

   They pick one of the sizes the check just priced and the most they would
   give up to sell it, and Elyra re-quotes that exact size on the five-minute
   tick, telling them once when it crosses the limit. Below the form, every
   size they watch of this position: its last valid reading with its sources
   and times, the last attempt when it failed, a wallet that no longer holds
   the size (with the fix), and pause, resume and remove. Nothing here
   trades or asks a wallet for anything.
--------------------------------------------------------------------------- */

const MASK = "▒▒▒▒▒▒";

/** A change's failure in the reader's language, by the server's code. */
function resultText(result: NonNullable<WatchResult>, t: ReturnType<typeof useT>): string {
  switch (result.code) {
    case "above_balance":
      return t("That is more than this wallet can sell in one swap now.");
    case "duplicate":
      return t("You already watch this exact size.");
    case "full":
      return t("You watch as many sizes as an account can. Remove one to add another.");
    case "not_held":
      return t("This wallet holds none of that token now.");
    case "no_wallet":
      return t("This account has no Solana wallet to read.");
    case "other_wallet":
      return t("This alert watches another wallet. Sign in with that wallet to change its size.");
    case "unconfigured":
      return t("Exit Watch alerts are not set up on this server yet.");
    case "rate_limited":
      return t("Too many changes. Try again in a minute.");
    case "conflict":
      return t("The alert changed while this was saved. Try again.");
    case "unauthorized":
      return t("Sign in to watch a size.");
    case "network":
      return t("The network did not answer. Nothing was changed.");
    default:
      return t("That could not be saved. Nothing was changed.");
  }
}

const OUTCOME: Record<Exclude<WatchOutcome, "valid" | "balance_short">, string> = {
  stale_reference: msg("CoinGecko's price was too old to judge against"),
  no_reference: msg("CoinGecko had no price to judge against"),
  reference_error: msg("CoinGecko could not be reached"),
  rate_limited: msg("Jupiter's rate limit was reached"),
  quote_error: msg("Jupiter's quote failed or did not answer in time"),
  stale_quote: msg("Jupiter's quote was too old to judge against"),
  below_minimum: msg("Jupiter does not quote a size this small"),
  balance_unknown: msg("The wallet's balance could not be read"),
};

export function WatchSize({ check, mint, now, masked }: { check: ExitCheck | null; mint: string; now: number | null; masked: boolean }) {
  const t = useT();
  const watches = useWatches(mint, true);
  const { state } = watches;
  const rules = state.rules;
  const holding = check !== null && check.position.kind === "holding" ? check : null;

  if (state.status === "unconfigured") {
    return (
      <Section>
        <p className="type-body-sm text-text-secondary">{t("Exit Watch alerts are not set up on this server yet.")}</p>
      </Section>
    );
  }

  return (
    <Section>
      {holding !== null && <WatchForm check={holding} rules={rules} delivery={state.delivery} intervalMinutes={state.intervalMinutes} masked={masked} onCreate={watches.create} onEnableChannels={watches.enableChannels} />}
      {state.status === "failed" && (
        <p className="type-body-sm flex flex-wrap items-center gap-2 text-text-secondary">
          {t("Your watched sizes could not be read.")}
          <Button size="xs" variant="ghost" onClick={() => void watches.refresh()}>
            <RefreshCw size={12} strokeWidth={1.5} aria-hidden />
            {t("Try again")}
          </Button>
        </p>
      )}
      {rules.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="type-label text-text-muted">{rules.length === 1 ? t("One size watched") : t("{count} sizes watched", { count: rules.length })}</h4>
          <ul className="flex flex-col gap-2">
            {rules.map((rule) => (
              <RuleCard
                key={rule.id}
                rule={rule}
                notices={state.notices.filter((notice) => notice.ruleId === rule.id)}
                now={now}
                masked={masked}
                onUpdate={watches.update}
                onRemove={watches.remove}
              />
            ))}
          </ul>
        </div>
      )}
      {holding === null && rules.length === 0 && state.status === "ready" && (
        <p className="type-body-sm text-text-secondary">{t("Run a check, then choose a size to watch.")}</p>
      )}
    </Section>
  );
}

function Section({ children }: { children: React.ReactNode }) {
  const t = useT();
  return (
    <section className="flex flex-col gap-3 rounded-card border border-border-subtle bg-surface-raised p-3" aria-labelledby="exit-watch-alerts-title">
      <h3 id="exit-watch-alerts-title" className="type-label flex items-center gap-1.5 text-text-secondary">
        <BellRing size={13} strokeWidth={1.5} aria-hidden />
        {t("Watch a size")}
        <InfoTip
          text={t(
            "Elyra re-quotes the exact size you choose and tells you once when selling it would cost more than your limit. It re-arms once a check is back at or under 90% of the limit. Alerts only read and tell; nothing is traded.",
          )}
        />
      </h3>
      {children}
    </section>
  );
}

/** The sizes a check priced that can be watched: every size above zero. */
function watchable(steps: readonly ExitStep[]): ExitStep[] {
  return steps.filter((step) => BigInt(step.amount) > BigInt(0));
}

function defaultLimit(check: ExitCheck): string {
  const value = Math.round(Number(check.tolerance.bps));
  return String(Math.min(MAX_SHORTFALL_BPS, Math.max(MIN_SHORTFALL_BPS, Number.isFinite(value) ? value : 100)));
}

function WatchForm({
  check,
  rules,
  delivery,
  intervalMinutes,
  masked,
  onCreate,
  onEnableChannels,
}: {
  check: ExitCheck;
  rules: WatchRule[];
  delivery: WatchDelivery | null;
  intervalMinutes: number | null;
  masked: boolean;
  onCreate: (amount: string, maxShortfallBps: number) => Promise<WatchResult>;
  onEnableChannels: () => Promise<WatchResult>;
}) {
  const t = useT();
  const steps = watchable(check.steps);
  const watched = new Set(rules.map((rule) => rule.amount));
  const first = steps.find((step) => step.amount === check.passing?.amount && !watched.has(step.amount)) ?? steps.find((step) => !watched.has(step.amount)) ?? null;
  const [chosen, setChosen] = useState<string | null>(first?.amount ?? null);
  const [limit, setLimit] = useState(() => defaultLimit(check));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const limitValue = parseLimit(limit.trim());
  const amount = chosen !== null && steps.some((step) => step.amount === chosen) && !watched.has(chosen) ? chosen : null;
  const unit = watchLabel(check.position);

  const submit = async () => {
    if (amount === null || limitValue === null) return;
    setSaving(true);
    setMessage(null);
    const result = await onCreate(amount, limitValue);
    setSaving(false);
    if (result === null) {
      setMessage({ tone: "ok", text: t("Watching {amount} {unit}. Its first reading comes with the next check, within five minutes.", { amount: masked ? MASK : watchAmount(check.position, amount), unit }) });
      setChosen(null);
    } else {
      setMessage({ tone: "error", text: resultText(result, t) });
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <fieldset className="flex min-w-0 flex-col gap-1.5">
        <legend className="type-label mb-1.5 text-text-muted">{t("Size to watch, from this check")}</legend>
        <div className="grid grid-cols-1 gap-1.5 @[34rem]:grid-cols-2">
          {steps.map((step) => {
            const taken = watched.has(step.amount);
            const selected = amount === step.amount;
            return (
              <label
                key={step.amount}
                className={cn(
                  "flex min-w-0 cursor-pointer items-center gap-2.5 rounded-control border px-2.5 py-2",
                  selected ? "border-accent bg-surface-hover" : "border-border-subtle hover:bg-surface-hover",
                  taken && "cursor-default opacity-60",
                )}
              >
                <input
                  type="radio"
                  name="exit-watch-size"
                  value={step.amount}
                  checked={selected}
                  disabled={taken || saving}
                  onChange={() => setChosen(step.amount)}
                  className="size-4 shrink-0 accent-[var(--accent)]"
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="type-data-sm truncate text-text-primary">
                    {masked ? MASK : formatTokenAmount(step.amountDecimal, check.position.decimals)} {unit}
                    <span className="text-text-muted"> · {sharesLabel(step.percents)}</span>
                  </span>
                  <span className="type-label text-text-muted">{taken ? t("Already watched") : stepNow(step, t)}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        <label className="flex flex-col gap-1">
          <span className="type-label flex items-center gap-1 text-text-muted">
            {t("Your limit")}
            <InfoTip text={t("The most you would give up against CoinGecko's price to sell this size, in whole basis points. 100 bps is 1%.")} />
          </span>
          <span className="relative">
            <input
              inputMode="numeric"
              value={limit}
              disabled={saving}
              onChange={(event) => setLimit(event.target.value)}
              aria-invalid={limitValue === null}
              aria-describedby={limitValue === null ? "exit-watch-limit-error" : undefined}
              className={cn(
                "type-data h-[var(--control-h)] w-28 rounded-control border bg-surface-base pl-2.5 pr-10 text-text-primary tabular-nums outline-none focus-visible:border-accent",
                limitValue === null ? "border-negative" : "border-border-strong",
              )}
            />
            <span aria-hidden className="type-label pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-text-muted">
              {t("bps")}
            </span>
          </span>
        </label>
        <Button variant="accent" onClick={() => void submit()} disabled={amount === null || limitValue === null || saving}>
          {saving ? <RefreshCw size={14} strokeWidth={1.5} aria-hidden className="animate-spin" /> : <BellRing size={14} strokeWidth={1.5} aria-hidden />}
          {t("Watch this size")}
        </Button>
      </div>
      {limitValue === null && (
        <p id="exit-watch-limit-error" className="type-label text-negative">
          {t("Use a whole number of basis points from {min} to {max}.", { min: MIN_SHORTFALL_BPS, max: MAX_SHORTFALL_BPS })}
        </p>
      )}
      {message !== null && (
        <p role="status" className={cn("type-body-sm", message.tone === "ok" ? "text-text-primary" : "text-negative")}>
          {message.text}
        </p>
      )}

      <p className="type-label text-text-muted">
        {intervalMinutes === null
          ? t("Re-quoted on a schedule. You are told once when it goes from within your limit to over it, or when no route is left.")
          : t("Re-quoted about every {minutes} minutes. You are told once when it goes from within your limit to over it, or when no route is left.", { minutes: intervalMinutes })}{" "}
        {limitValue !== null && t("It re-arms once a check is back at or under {bps} bps.", { bps: formatBps(rearmBps(limitValue)) })}
      </p>
      {delivery !== null && <DeliveryLine delivery={delivery} onEnable={onEnableChannels} />}
    </div>
  );
}

/** What this check said about a size, for the picker. */
function stepNow(step: ExitStep, t: ReturnType<typeof useT>): string {
  if (step.status === "quoted" && step.shortfallBps !== null) {
    return step.withinTolerance === false
      ? t("{bps} bps now · over this check's tolerance", { bps: formatSignedBps(step.shortfallBps).replace(/^\+/, "") })
      : t("{bps} bps now", { bps: formatSignedBps(step.shortfallBps).replace(/^\+/, "") });
  }
  if (step.status === "no_route" || step.status === "below_minimum") return t("No route at this check");
  return t("Not priced at this check");
}

/** Where a crossing goes — the same rule the sender applies — and the one switch that sends it further. */
function DeliveryLine({ delivery, onEnable }: { delivery: WatchDelivery; onEnable: () => Promise<WatchResult> }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const further =
    !delivery.exitWatchAlerts ? null
    : delivery.telegram && delivery.push ? t("Also sent to Telegram and as a push to your phone.")
    : delivery.telegram ? t("Also sent to Telegram.")
    : delivery.push ? t("Also sent as a push to your phone.")
    : t("Exit Watch alerts are on, but no Telegram chat or phone is linked.");
  return (
    <div className="type-label flex flex-wrap items-center gap-x-2 gap-y-1 text-text-secondary">
      <span>{delivery.inbox ? t("A crossing goes to your notification bell and the app's inbox.") : t("A crossing goes to your notification bell.")}</span>
      {further !== null ? (
        <span>{further}</span>
      ) : (
        <>
          <span className="text-text-muted">{t("Telegram and push are off for Exit Watch alerts.")}</span>
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setFailed((await onEnable()) !== null);
              setBusy(false);
            }}
          >
            {busy && <RefreshCw size={12} strokeWidth={1.5} aria-hidden className="animate-spin" />}
            {t("Turn them on")}
          </Button>
          {failed && <span className="text-negative">{t("Could not save that. Nothing was changed.")}</span>}
        </>
      )}
    </div>
  );
}

/** A rule's state in a few words, and whether it needs the person. */
function ruleBadge(rule: WatchRule, t: ReturnType<typeof useT>): { text: string; tone: "muted" | "ok" | "caution" } {
  if (rule.status === "paused") return { text: t("Paused"), tone: "muted" };
  if (rule.balanceShort) return { text: t("Wallet below this size"), tone: "caution" };
  if (rule.state === "pending") return { text: t("Waiting for its first reading"), tone: "muted" };
  if (!rule.armed) return { text: t("Alerted · re-arms at {bps} bps", { bps: formatBps(rearmBps(rule.maxShortfallBps)) }), tone: "caution" };
  if (rule.state === "within") return { text: t("Within your limit"), tone: "ok" };
  if (rule.state === "no_route") return { text: t("No route · alerts once one is back within your limit"), tone: "caution" };
  return { text: t("Over your limit · alerts once it is back within"), tone: "caution" };
}

function RuleCard({
  rule,
  notices,
  now,
  masked,
  onUpdate,
  onRemove,
}: {
  rule: WatchRule;
  notices: WatchNotice[];
  now: number | null;
  masked: boolean;
  onUpdate: ReturnType<typeof useWatches>["update"];
  onRemove: ReturnType<typeof useWatches>["remove"];
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unit = watchLabel(rule);
  const size = masked ? MASK : watchAmount(rule, rule.amount);
  const badge = ruleBadge(rule, t);
  const evidence = rule.evidence;
  const failedAttempt = rule.outcome !== null && rule.outcome !== "valid" && rule.outcome !== "balance_short" ? rule.outcome : null;
  const balance = rule.balance === null ? null : BigInt(rule.balance);

  const act = async (work: () => Promise<WatchResult>) => {
    setBusy(true);
    setError(null);
    const result = await work();
    setBusy(false);
    if (result !== null) setError(resultText(result, t));
  };

  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-control border border-border-subtle bg-surface-base p-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="type-data-sm min-w-0 text-text-primary">
          {t("{amount} {unit}", { amount: size, unit })}
          <span className="text-text-muted"> · {t("limit {bps} bps", { bps: formatBps(String(rule.maxShortfallBps)) })}</span>
        </span>
        <span
          className={cn(
            "type-label rounded-chip border px-2 py-0.5",
            badge.tone === "ok" && "border-border-subtle text-text-secondary",
            badge.tone === "muted" && "border-border-subtle text-text-muted",
            badge.tone === "caution" && "border-caution text-caution",
          )}
        >
          {badge.text}
        </span>
      </div>

      {evidence !== null && rule.validAt !== null && (
        <div className="flex flex-col gap-0.5">
          <span className="type-label text-text-secondary">
            {rule.state === "no_route"
              ? t("Last reading: no route to sell this size")
              : rule.shortfallBps !== null
                ? t("Last reading: {bps} bps under CoinGecko's price", { bps: formatSignedBps(rule.shortfallBps).replace(/^\+/, "") })
                : t("Last reading")}
            {now !== null && (
              <>
                {" · "}
                <time dateTime={rule.validAt} title={formatTimestamp(rule.validAt, t.locale)}>
                  {formatRelativeTime(rule.validAt, now, t.locale)}
                </time>
              </>
            )}
          </span>
          <span className="flex flex-wrap gap-x-3 gap-y-0.5">
            {evidence.token !== null && (
              <SourceLine
                name="CoinGecko"
                href={evidence.token.basis === "onchain" ? GECKOTERMINAL_URL : COINGECKO_API_URL}
                detail={evidence.token.basis === "aggregate" ? t("aggregated price") : t("on-chain price")}
                at={evidence.token.observedAt}
                now={now}
              />
            )}
            <SourceLine name="Jupiter" href={JUPITER_URL} detail={evidence.quote === null ? t("no route") : t("quote")} at={evidence.quote?.quotedAt ?? evidence.checkedAt} now={now} />
          </span>
        </div>
      )}

      {failedAttempt !== null && rule.checkedAt !== null && rule.status === "active" && (
        <p className="type-label text-text-muted">
          {t("Last check {time}: {reason}. The reading before it stands; it tries again in a few minutes.", {
            time: now === null ? formatTimestamp(rule.checkedAt, t.locale) : formatRelativeTime(rule.checkedAt, now, t.locale),
            reason: t(OUTCOME[failedAttempt]),
          })}
        </p>
      )}

      {rule.balanceShort && balance !== null && (
        <div className="flex flex-wrap items-center gap-2 rounded-control border border-caution px-2.5 py-2">
          <p className="type-label min-w-0 flex-1 text-text-secondary">
            {balance > BigInt(0)
              ? t("This wallet can now sell {balance} {unit}, less than the size watched. It is not re-quoted until that changes.", { balance: masked ? MASK : watchAmount(rule, rule.balance as string), unit })
              : t("This wallet holds none of this token now. It is not re-quoted until that changes.")}
          </p>
          {balance > BigInt(0) && (
            <Button size="xs" variant="quiet" disabled={busy} onClick={() => void act(() => onUpdate(rule.id, { action: "resize", amount: rule.balance as string }))}>
              {t("Watch {balance} {unit} instead", { balance: masked ? MASK : watchAmount(rule, rule.balance as string), unit })}
            </Button>
          )}
        </div>
      )}

      {notices.length > 0 && (
        <ul className="flex flex-col gap-0.5">
          {notices.slice(0, 3).map((notice) => (
            <li key={notice.id} className="type-label text-text-secondary">
              <BellRing size={11} strokeWidth={1.5} aria-hidden className="mr-1 inline text-caution" />
              {notice.state === "no_route"
                ? t("Alerted {time}: no route", { time: now === null ? formatTimestamp(notice.createdAt, t.locale) : formatRelativeTime(notice.createdAt, now, t.locale) })
                : t("Alerted {time}: {bps} bps", {
                    time: now === null ? formatTimestamp(notice.createdAt, t.locale) : formatRelativeTime(notice.createdAt, now, t.locale),
                    bps: notice.shortfallBps === null ? "—" : formatBps(notice.shortfallBps),
                  })}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {rule.status === "active" ? (
          <Button size="xs" variant="ghost" disabled={busy} onClick={() => void act(() => onUpdate(rule.id, { action: "pause" }))}>
            <Pause size={12} strokeWidth={1.5} aria-hidden />
            {t("Pause")}
          </Button>
        ) : (
          <Button size="xs" variant="ghost" disabled={busy} onClick={() => void act(() => onUpdate(rule.id, { action: "resume" }))}>
            <Play size={12} strokeWidth={1.5} aria-hidden />
            {t("Resume")}
          </Button>
        )}
        {confirming ? (
          <>
            <Button size="xs" variant="danger" disabled={busy} onClick={() => void act(() => onRemove(rule.id))}>
              {busy && <RefreshCw size={12} strokeWidth={1.5} aria-hidden className="animate-spin" />}
              {t("Remove")}
            </Button>
            <Button size="xs" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
              {t("Keep")}
            </Button>
          </>
        ) : (
          <Button size="xs" variant="ghost" disabled={busy} onClick={() => setConfirming(true)} aria-label={t("Remove the alert for {amount} {unit}", { amount: size, unit })}>
            <Trash2 size={12} strokeWidth={1.5} aria-hidden />
            {t("Remove")}
          </Button>
        )}
        {rule.status === "paused" && <span className="type-label text-text-muted">{t("Resuming starts from a fresh reading.")}</span>}
      </div>
      {error !== null && <p className="type-label text-negative">{error}</p>}
    </li>
  );
}
