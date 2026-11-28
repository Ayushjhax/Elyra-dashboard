"use client";

import { useState } from "react";
import { Bot, FileText, History, Pause, Play, Plus, Trash2 } from "lucide-react";
import { SkeletonRows } from "@/components/portfolio/primitives";
import { DrawerCard } from "@/components/shell/RouteDrawer";
import { Button } from "@/components/ui/Button";
import { Notice, Segmented } from "@/components/scout/parts";
import { LIMITS } from "@/lib/autotrade/rules";
import { formatRelativeTime } from "@/lib/format";
import { useT } from "@/lib/i18n/client";
import type { Translator } from "@/lib/i18n/translate";
import { AUTOBUY_LIMITS, type SideChoice, type Trigger } from "@/lib/scout/autobuy";
import { ruleFormProblem, type RuleField, type RuleProblem } from "@/lib/scout/ruleForm";
import type { AutoBuysResponse, AutoBuyView } from "@/lib/scout/types";
import { useScoutFeed, type ScoutFeed } from "@/lib/scout/useScout";
import { useMinute } from "@/lib/useClock";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   Auto-buys: a rule opens a trade when code sees smart money crowd into a
   market, or an exchange officially announce a listing. Paper first; every
   order goes through the chart ticket's own path, with its take-profit and
   stop-loss sent with it. A read of a video or article never triggers one.
--------------------------------------------------------------------------- */

const FIELD = "type-body-sm h-9 w-full rounded-control border bg-surface-base px-2.5 text-text-primary tabular-nums";

function NumberField({
  id,
  label,
  value,
  onChange,
  min,
  max,
  step,
  invalid,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (next: number) => void;
  min: number;
  max: number;
  step: number;
  invalid: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="type-label text-text-secondary">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        className={cn(FIELD, invalid ? "border-negative/60" : "border-border-strong")}
        value={Number.isFinite(value) ? value : ""}
        min={min}
        max={max}
        step={step}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? "rule-problem" : undefined}
        /* Empty is not zero: it stays empty, and the form says the field is missing. */
        onChange={(event) => onChange(event.target.value === "" ? Number.NaN : Number(event.target.value))}
      />
    </div>
  );
}

/** A group's heading inside the form. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2 border-t border-border-subtle pt-3">
      <legend className="type-eyebrow float-left mb-0.5 w-full text-text-muted">{title}</legend>
      {children}
    </fieldset>
  );
}

const money = (value: number) => value.toLocaleString("en-US");

/** The form's problem in words, with the bounds it was held to. */
function problemText(problem: RuleProblem, t: Translator): string {
  if (problem.kind === "liquidation") return t("At that leverage the position would be liquidated before the stop-loss. Lower one of them.");
  switch (problem.field) {
    case "minWallets":
      return t("Wallets must be a whole number from {min} to {max}.", { min: AUTOBUY_LIMITS.minWallets, max: AUTOBUY_LIMITS.maxWallets });
    case "sizeUsd":
      return t("Size must be between ${min} and ${max}.", { min: money(LIMITS.minSizeUsd), max: money(LIMITS.maxSizeUsd) });
    case "leverage":
      return t("Leverage must be a whole number from 1 to {max}.", { max: LIMITS.maxLeverage });
    case "takeProfitPct":
      return t("Take-profit must be between {min}% and {max}%.", { min: LIMITS.minTakeProfitPct, max: LIMITS.maxTakeProfitPct });
    case "stopLossPct":
      return t("Stop-loss must be between {min}% and {max}%.", { min: LIMITS.minStopLossPct, max: LIMITS.maxStopLossPct });
    case "maxPerDay":
      return t("Trades a day must be a whole number from 1 to {max}.", { max: AUTOBUY_LIMITS.maxPerDay });
  }
}

function RuleForm({ feed, coins, live }: { feed: ScoutFeed<AutoBuysResponse>; coins: string[]; live: boolean }) {
  const t = useT();
  const [name, setName] = useState("");
  const [trigger, setTrigger] = useState<Trigger>("smart_money");
  const [side, setSide] = useState<SideChoice>("long");
  const [picked, setPicked] = useState<string[]>([]);
  const [minWallets, setMinWallets] = useState(4);
  const [sizeUsd, setSizeUsd] = useState(100);
  const [leverage, setLeverage] = useState(2);
  const [takeProfitPct, setTakeProfitPct] = useState(6);
  const [stopLossPct, setStopLossPct] = useState(3);
  const [maxPerDay, setMaxPerDay] = useState(2);
  const [mode, setMode] = useState<"paper" | "live">("paper");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const problem = ruleFormProblem({ trigger, minWallets, sizeUsd, leverage, takeProfitPct, stopLossPct, maxPerDay });
  const off = (field: RuleField) => problem?.field === field;
  const fallbackName = trigger === "listing" ? t("Listing buyer") : t("Smart-money follower");

  const save = async () => {
    if (saving || problem !== null) return;
    setSaving(true);
    setError(null);
    const result = await feed.write("/api/scout/autobuys", "POST", {
      name: name.trim() === "" ? fallbackName : name,
      trigger,
      side: trigger === "listing" ? "long" : side,
      coins: picked,
      minWallets,
      sizeUsd,
      leverage,
      takeProfitPct,
      stopLossPct,
      maxPerDay,
      mode,
    });
    setSaving(false);
    /* On a refusal every value stays as typed, so the person fixes one field rather than starting again. */
    if (result.error !== null) setError(result.error);
    else setName("");
  };

  return (
    /* noValidate: the browser's own check would refuse values the server
       accepts — a step of 0.5 from a minimum of 0.3 makes 6 a "mismatch" —
       and block the submit without a word. The bounds are ruleFormProblem's,
       shown beside the button. */
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="flex flex-col gap-1">
        <label htmlFor="rule-name" className="type-label text-text-secondary">
          {t("Name")}
        </label>
        <input id="rule-name" className={cn(FIELD, "border-border-strong")} value={name} maxLength={AUTOBUY_LIMITS.maxName} onChange={(event) => setName(event.target.value)} placeholder={fallbackName} />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="type-label text-text-secondary">{t("Trigger")}</span>
        <Segmented
          stretch
          label={t("Trigger")}
          value={trigger}
          onChange={setTrigger}
          options={[
            ["smart_money", t("Smart money opens")],
            ["listing", t("Official listing")],
          ]}
        />
        <p className="type-label text-text-secondary">
          {trigger === "smart_money"
            ? t("Fires when at least the wallets you set, from the most profitable Hyperliquid traders, open the same side of a market within an hour. A rule acts on a market at most once a UTC day.")
            : t("Fires when Bybit, OKX or Upbit announces, in its own feed, a listing of a coin Hyperliquid trades. Only announcements from the last two hours; only buys.")}
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="type-label text-text-secondary">{t("Follow")}</span>
        {trigger === "smart_money" ? (
          <Segmented
            stretch
            label={t("Follow")}
            value={side}
            onChange={setSide}
            options={[
              ["long", t("Longs")],
              ["short", t("Shorts")],
              ["both", t("Both")],
            ]}
          />
        ) : (
          <p className="type-label rounded-control border border-border-subtle bg-surface-base px-3 py-2 text-text-secondary">{t("Longs only: a listing rule buys and never shorts.")}</p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <span id="rule-markets" className="type-label text-text-secondary">
            {picked.length === 0 ? t("Markets: every crypto market Elyra trades") : t("Markets: {count} chosen", { count: picked.length })}
          </span>
          {picked.length > 0 && (
            <button type="button" onClick={() => setPicked([])} className="type-label text-text-muted underline-offset-2 hover:text-text-primary hover:underline">
              {t("Clear")}
            </button>
          )}
        </div>
        <div role="group" aria-labelledby="rule-markets" className="flex flex-wrap gap-1.5">
          {coins.map((coin) => (
            <button
              key={coin}
              type="button"
              aria-pressed={picked.includes(coin)}
              onClick={() => setPicked((current) => (current.includes(coin) ? current.filter((entry) => entry !== coin) : [...current, coin]))}
              className={cn(
                "type-data-sm h-8 rounded-control border px-2.5 transition-colors duration-[var(--dur-fast)] ease-brand",
                picked.includes(coin) ? "border-accent bg-accent-quiet text-text-primary" : "border-border-strong text-text-secondary hover:bg-surface-hover hover:text-text-primary",
              )}
            >
              {coin}
            </button>
          ))}
        </div>
      </div>

      <Group title={trigger === "smart_money" ? t("Threshold and limits") : t("Limits")}>
        <div className="@container">
          <div className="grid grid-cols-1 gap-2 @[17.5rem]:grid-cols-2 @[28rem]:grid-cols-3">
            {trigger === "smart_money" && (
              <NumberField id="rule-wallets" label={t("Wallets at least")} value={minWallets} onChange={setMinWallets} min={AUTOBUY_LIMITS.minWallets} max={AUTOBUY_LIMITS.maxWallets} step={1} invalid={off("minWallets")} />
            )}
            <NumberField id="rule-size" label={t("Size (USD)")} value={sizeUsd} onChange={setSizeUsd} min={LIMITS.minSizeUsd} max={LIMITS.maxSizeUsd} step={10} invalid={off("sizeUsd")} />
            <NumberField id="rule-leverage" label={t("Leverage")} value={leverage} onChange={setLeverage} min={1} max={LIMITS.maxLeverage} step={1} invalid={off("leverage")} />
            <NumberField id="rule-tp" label={t("Take-profit %")} value={takeProfitPct} onChange={setTakeProfitPct} min={LIMITS.minTakeProfitPct} max={LIMITS.maxTakeProfitPct} step={0.5} invalid={off("takeProfitPct")} />
            <NumberField id="rule-sl" label={t("Stop-loss %")} value={stopLossPct} onChange={setStopLossPct} min={LIMITS.minStopLossPct} max={LIMITS.maxStopLossPct} step={0.5} invalid={off("stopLossPct")} />
            <NumberField id="rule-per-day" label={t("Trades a day at most")} value={maxPerDay} onChange={setMaxPerDay} min={1} max={AUTOBUY_LIMITS.maxPerDay} step={1} invalid={off("maxPerDay")} />
          </div>
        </div>
        <p className="type-label text-text-muted">{t("Every order also passes your account limits and daily loss limit, and carries its take-profit and stop-loss.")}</p>
      </Group>

      <Group title={t("Account")}>
        <Segmented
          stretch
          label={t("Account")}
          value={mode}
          onChange={(next) => setMode(next === "live" && !live ? "paper" : next)}
          options={[
            ["paper", t("Paper")],
            ["live", t("Live")],
          ]}
        />
        {!live ? (
          <p className="type-label text-text-muted">{t("Live trading is switched off on this server, so rules run on paper.")}</p>
        ) : mode === "live" ? (
          <p className="type-label text-caution">{t("Live: this rule places real orders on Hyperliquid with your trading key.")}</p>
        ) : null}
      </Group>

      <p className="type-label flex items-center gap-2 text-text-secondary">
        <FileText size={14} strokeWidth={1.5} aria-hidden className="shrink-0 text-text-muted" />
        {t("Articles never trigger trades.")}
      </p>

      <div className="flex flex-col gap-2 border-t border-border-subtle pt-3">
        <Button
          type="submit"
          variant="accent"
          className="w-full disabled:border disabled:border-border-strong"
          disabled={saving || problem !== null || !feed.signedIn}
          aria-describedby={problem !== null ? "rule-problem" : undefined}
        >
          {saving ? t("Creating…") : t("Create rule")}
        </Button>
        {problem !== null && (
          <p id="rule-problem" role="status" className="type-label text-negative">
            {problemText(problem, t)}
          </p>
        )}
        {error !== null && <Notice tone="negative">{error}</Notice>}
      </div>
    </form>
  );
}

function RuleRow({ rule, feed }: { rule: AutoBuyView; feed: ScoutFeed<AutoBuysResponse> }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const act = (url: string, method: "PATCH" | "DELETE", body?: unknown) => {
    setBusy(true);
    void feed.write(url, method, body).finally(() => setBusy(false));
  };
  const what =
    rule.trigger === "smart_money"
      ? t("When {wallets}+ smart-money wallets open {side}", { wallets: rule.minWallets, side: rule.side === "both" ? t("either side") : rule.side === "long" ? t("longs") : t("shorts") })
      : t("When an exchange officially announces a listing");
  return (
    <li className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-2">
        <span className="type-body-sm min-w-0 truncate font-medium text-text-primary">{rule.name}</span>
        <span className={cn("type-eyebrow shrink-0", rule.status === "active" ? "text-positive" : "text-text-muted")}>
          {rule.status === "active" ? t("On") : t("Paused")} · {rule.mode === "live" ? t("Live") : t("Paper")}
        </span>
      </div>
      <span className="type-label text-text-secondary">{what}</span>
      <span className="type-label text-text-muted">
        {t("${size} at {leverage}x · take-profit {tp}% · stop-loss {sl}% · {used} of {max} today", {
          size: rule.sizeUsd,
          leverage: rule.leverage,
          tp: rule.takeProfitPct,
          sl: rule.stopLossPct,
          used: rule.firedToday,
          max: rule.maxPerDay,
        })}
        {rule.coins.length > 0 && ` · ${rule.coins.join(", ")}`}
      </span>
      <div className="mt-1 flex flex-wrap gap-2">
        <Button size="xs" variant="quiet" disabled={busy} onClick={() => act(`/api/scout/autobuys/${rule.id}`, "PATCH", { status: rule.status === "active" ? "paused" : "active" })}>
          {rule.status === "active" ? <Pause size={12} aria-hidden /> : <Play size={12} aria-hidden />}
          {rule.status === "active" ? t("Pause") : t("Resume")}
        </Button>
        <Button size="xs" variant="ghost" disabled={busy} onClick={() => act(`/api/scout/autobuys/${rule.id}`, "DELETE")} aria-label={t("Delete {name}", { name: rule.name })}>
          <Trash2 size={12} aria-hidden /> {t("Delete")}
        </Button>
      </div>
    </li>
  );
}

export function AutoBuysTab() {
  const t = useT();
  const now = useMinute();
  const feed = useScoutFeed<AutoBuysResponse>("/api/scout/autobuys", { needsAuth: true, pollMs: 60_000 });
  const data = feed.data;

  if (feed.ready && !feed.signedIn) return <Notice>{t("Sign in to set up auto-buys.")}</Notice>;

  const readable = data !== null && data.error === null;
  const full = readable && data.rules.length >= AUTOBUY_LIMITS.maxRules;

  return (
    <>
      {feed.error !== null && <Notice tone="negative">{feed.error}</Notice>}
      {data?.error && <Notice tone="caution">{data.error}</Notice>}

      {/* No form while the rules cannot be read: a rule could not be saved either. */}
      {readable && !full && (
        <DrawerCard icon={Plus} title={t("New rule")} right={<span className="type-label shrink-0 text-text-muted">{data.live ? t("Paper or live") : t("Paper")}</span>}>
          <RuleForm feed={feed} coins={data.coins ?? []} live={data.live ?? false} />
        </DrawerCard>
      )}

      <DrawerCard icon={Bot} title={t("Your rules")} right={readable ? <span className="type-label shrink-0 text-text-muted">{t("{count} of {max}", { count: data.rules.length, max: AUTOBUY_LIMITS.maxRules })}</span> : undefined}>
        {feed.loading && data === null ? (
          <SkeletonRows rows={3} />
        ) : !readable ? null : data.rules.length === 0 ? (
          <p className="type-body-sm text-text-secondary">{t("No rules yet.")}</p>
        ) : (
          <>
            <ul className="flex flex-col divide-y divide-border-subtle">
              {data.rules.map((rule) => (
                <RuleRow key={rule.id} rule={rule} feed={feed} />
              ))}
            </ul>
            {full && <p className="type-label mt-3 text-text-muted">{t("That is the most rules at once. Delete one to add another.")}</p>}
          </>
        )}
      </DrawerCard>

      <DrawerCard icon={History} title={t("What the rules did")}>
        {(data?.fires ?? []).length === 0 ? (
          <p className="type-body-sm text-text-secondary">{t("Nothing yet. The rules are checked every five minutes.")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border-subtle">
            {data?.fires.map((fire) => (
              <li key={fire.id} className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="type-body-sm text-text-primary">
                    {fire.coin} <span className={fire.side === "long" ? "text-positive" : "text-negative"}>{fire.side === "long" ? t("long") : t("short")}</span>
                  </span>
                  <span className={cn("type-eyebrow", fire.outcome === "opened" ? "text-positive" : "text-caution")}>{fire.outcome === "opened" ? t("Opened") : t("Not opened")}</span>
                </div>
                <span className="type-label text-text-secondary">{fire.reason}</span>
                <span className="type-label text-text-muted">
                  {fire.ruleName}
                  {now !== null && ` · ${formatRelativeTime(fire.at, now, t.locale)}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </DrawerCard>

      <p className="type-label px-1 text-text-muted">
        {t("A rule opens a trade when code sees a signal: smart money crowding into a market, or an exchange's own listing announcement. Paper unless you choose live. Every order goes through the chart ticket's own path, with its take-profit and stop-loss, your account limits and your daily loss limit. A video or article you read never triggers a trade.")}
      </p>
    </>
  );
}
