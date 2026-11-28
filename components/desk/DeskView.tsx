"use client";

import { useState } from "react";
import { ShieldCheck, Users } from "lucide-react";
import { Card, Label, Problem, field } from "@/components/arena/parts";
import { MarketOptions } from "@/components/automation/MarketOptions";
import { SkeletonRows } from "@/components/portfolio/primitives";
import { useElyraAuth } from "@/components/providers/PrivyClientProvider";
import { InfoTip } from "@/components/shell/RouteDrawer";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { HORIZONS, NOTE_LIMIT, WITHHELD, statementTime, type HorizonId, type Stage } from "@/lib/desk/protocol";
import type { DeskResponse, DeskRunView, DeskTurnView } from "@/lib/desk/types";
import { useDesk, type DeskFeed } from "@/lib/desk/useDesk";
import { marketFor } from "@/lib/autotrade/rules";
import { formatPriceUsd, formatRelativeTime } from "@/lib/format";
import { useT } from "@/lib/i18n/client";
import { msg, type Translator } from "@/lib/i18n/translate";
import { useSecond } from "@/lib/useClock";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   The Desk: a committee of AI models from different labs that forecasts one
   market question together, by a fixed procedure, and is scored on it.

   The page shows the committee at work — who is seated, the stage it is at,
   each member's view before and after review, the pooled vote and the memo
   with its dissent — and the scoreboard that says whether the committee
   beats its best member. Words only: the Desk never trades. The procedure
   is in lib/desk/protocol.ts.
--------------------------------------------------------------------------- */

const STEPS: readonly { stage: Stage; label: string }[] = [
  { stage: "facts", label: msg("Fact sheet") },
  { stage: "brief", label: msg("Assignments") },
  { stage: "independent", label: msg("Independent views") },
  { stage: "review", label: msg("Anonymised review") },
  { stage: "memo", label: msg("Vote and memo") },
  { stage: "done", label: msg("Done") },
];
const stepIndex = (stage: Stage) => (stage === "vote" ? 4 : STEPS.findIndex((step) => step.stage === stage));

const pctTone = (p: number | null) => (p === null ? "text-text-muted" : p > 52 ? "text-positive" : p < 48 ? "text-negative" : "text-text-primary");
const marketLabel = (coin: string) => marketFor(coin)?.label ?? coin;
/* The scoreboard's own row. The server names it in English; it is compared in English and shown translated. */
const DESK_ROW = "The desk";
/* Horizon labels and seat titles arrive as English data (lib/desk) and are translated where they render. */
const horizonText = (t: Translator, id: string) => {
  const label = HORIZONS.find((entry) => entry.id === id)?.label;
  return label === undefined ? id : t(label);
};

function untilText(ms: number, t: Translator): string {
  if (ms <= 0) return t("now");
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return t("{minutes}m", { minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return t("{hours}h {minutes}m", { hours, minutes: minutes % 60 });
  return t("{days}d {hours}h", { days: Math.floor(hours / 24), hours: hours % 24 });
}

/* ---- convening ---- */

/**
 * Why the desk cannot be convened right now, in words, or null when it can.
 * Shown beside the button rather than leaving a grey button to explain itself.
 */
function blocked(data: DeskResponse, voters: number, working: boolean, t: Translator): string | null {
  if (working) return t("The desk is in session. The next one can be convened when it finishes.");
  if (data.runsLeft <= 0) return t("You have used today's {perDay} sessions. More open at 00:00 UTC.", { perDay: data.runsPerDay });
  if (voters === 0) return t("No voting member is seated on this deployment. The desk needs at least two.");
  if (voters === 1) return t("Only 1 voting member is seated on this deployment. The desk needs at least two.");
  return null;
}

function Convene({ data, feed, onConvened }: { data: DeskResponse; feed: DeskFeed; onConvened: (id: string) => void }) {
  const t = useT();
  const [market, setMarket] = useState("BTC");
  const [horizon, setHorizon] = useState<HorizonId>("24h");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const voters = data.seats.filter((seat) => seat.seated && seat.votes).length;
  const working = data.runs.some((run) => run.stage !== "done" && run.stage !== "failed");
  const reason = blocked(data, voters, working, t);
  return (
    /* The question leads: it is what the committee will settle, and it is
       built from the two choices under it, so changing either rewrites it. */
    <section aria-labelledby="desk-question" className="flex min-w-0 flex-col gap-3 rounded-panel border border-border-subtle bg-surface-raised p-4 @max-[340px]:p-3">
      <header className="flex flex-col gap-1">
        <h2 id="desk-question" aria-live="polite" className="type-h1 text-balance text-text-primary">
          {t("Will {market} close higher in {horizon}?", { market: marketLabel(market), horizon: horizonText(t, horizon) })}
        </h2>
        <p className="type-label text-text-muted">{t("The question is always one the market will settle: will it close above its price now, at that time?")}</p>
      </header>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (busy || reason !== null) return;
          setBusy(true);
          void feed
            .write("/api/desk", "POST", { market, horizon, note })
            .then((result) => {
              setProblem(result.error);
              if (result.error === null && typeof result.body.id === "string") {
                setNote("");
                onConvened(result.body.id);
              }
            })
            .finally(() => setBusy(false));
        }}
      >
        {/* Each pair stacks in a narrow drawer rather than squeezing a select below its label. */}
        <div className="@container">
          <div className="grid grid-cols-1 gap-3 @[17.5rem]:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-1">
              <Label htmlFor="desk-market">{t("Market")}</Label>
              <select id="desk-market" className={field} value={market} onChange={(event) => setMarket(event.target.value)}>
                <MarketOptions />
              </select>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <Label htmlFor="desk-horizon">{t("Settles in")}</Label>
              <select id="desk-horizon" className={field} value={horizon} onChange={(event) => setHorizon(event.target.value as HorizonId)}>
                {HORIZONS.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {t(entry.label)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="desk-note">{t("Anything for the desk to weigh (optional)")}</Label>
          <input
            id="desk-note"
            className={field}
            value={note}
            maxLength={NOTE_LIMIT}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t("An event, a worry, a hunch")}
          />
        </div>
        <p className="type-label text-text-secondary">
          {voters === 1 ? t("1 voting member") : t("{count} voting members", { count: voters })}
          <span aria-hidden className="text-text-muted"> · </span>
          <span className={cn(data.runsLeft <= 0 && "text-caution")}>
            {t("{left} of {perDay} sessions left today", { left: data.runsLeft, perDay: data.runsPerDay })}
          </span>
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" variant="accent" aria-describedby={reason !== null ? "desk-blocked" : undefined} disabled={busy || reason !== null}>
            {working ? t("The desk is in session") : busy ? t("Convening") : t("Convene the desk")}
          </Button>
          {/* The Desk's standing status, always in view: it forecasts, it never trades. */}
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck size={14} strokeWidth={1.5} aria-hidden className="text-text-muted" />
            <span className="type-label text-text-secondary">{t("Research only")}</span>
            <InfoTip text={t("The desk's output is words, a probability and a record. Nothing at the desk places, closes or sizes a trade.")} />
          </span>
        </div>
        {reason !== null && (
          <p id="desk-blocked" role="status" className="type-label text-text-secondary">
            {reason}
          </p>
        )}
        <Problem text={problem} />
      </form>
    </section>
  );
}

/* ---- a run ---- */

function Stepper({ run }: { run: DeskRunView }) {
  const t = useT();
  const at = run.stage === "failed" ? -1 : stepIndex(run.stage);
  return (
    <ol className="flex flex-wrap gap-x-3 gap-y-1" aria-label={t("Where the desk is")}>
      {STEPS.map((step, index) => (
        <li
          key={step.stage}
          aria-current={index === at ? "step" : undefined}
          className={cn(
            "type-label",
            index < at || run.stage === "done" ? "text-text-secondary" : index === at ? "text-text-primary underline underline-offset-4" : "text-text-muted",
          )}
        >
          {t(step.label)}
        </li>
      ))}
    </ol>
  );
}

function MemberRow({ turns }: { turns: DeskTurnView[] }) {
  const t = useT();
  const first = turns.find((turn) => turn.round === "independent");
  const review = turns.find((turn) => turn.round === "review");
  const head = review ?? first;
  if (head === undefined) return null;
  return (
    <li className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-2">
        <span className="type-data-sm min-w-0 truncate text-text-primary">
          {t(head.title)} <span className="type-label text-text-muted">· {head.lab} · {head.model}</span>
        </span>
        <span className="type-data-sm shrink-0 tabular-nums">
          {first?.p !== null && first?.p !== undefined && review?.p !== undefined && review.p !== null && review.p !== first.p && (
            <span className="text-text-muted">{first.p}% → </span>
          )}
          <span className={pctTone(head.p)}>{head.p === null ? "—" : `${head.p}%`}</span>
        </span>
      </div>
      {first?.thesis && <p className={cn("type-body-sm", first.flagged ? "text-caution" : "text-text-secondary")}>{first.flagged ? t(WITHHELD) : first.thesis}</p>}
      {review?.thesis && review.thesis.length > 0 && (
        <p className={cn("type-label", review.flagged ? "text-caution" : "text-text-muted")}>
          {t("After review: {thesis}", { thesis: review.flagged ? t(WITHHELD) : review.thesis })}
        </p>
      )}
      <span className="type-label text-text-muted">
        {/* The server writes one of a fixed set of sentences (lib/desk/protocol.ts), each with its Chinese. */}
        {head.error !== null
          ? t(head.error)
          : review?.weight !== null && review?.weight !== undefined
            ? t("Weight {weight}", { weight: review.weight.toFixed(2) })
            : first !== undefined && review === undefined
              ? t("Waiting for review")
              : ""}
        {review?.brier !== null && review?.brier !== undefined && <> · {t("Brier {brier}", { brier: review.brier.toFixed(3) })}</>}
      </span>
    </li>
  );
}

/**
 * The memo code writes when there is no chair, or the chair's strayed from
 * the facts — built here from the run's own numbers so it reads in the
 * reader's language. Each member's final vote is its review, or its
 * independent view when the review could not be read.
 */
function CodeMemo({ run }: { run: DeskRunView }) {
  const t = useT();
  const votes = [...new Set(run.turns.map((turn) => turn.seat))]
    .map((seat) => {
      const first = run.turns.find((turn) => turn.seat === seat && turn.round === "independent");
      const review = run.turns.find((turn) => turn.seat === seat && turn.round === "review");
      return review?.p ?? first?.p ?? null;
    })
    .filter((p): p is number => p !== null);
  const parts = [t("The desk puts {p}% on this.", { p: run.pFinal ?? 0 })];
  if (votes.length === 1) parts.push(t("1 member voted, at {p}%.", { p: votes[0] }));
  if (votes.length > 1) parts.push(t("{count} members voted, from {low}% to {high}%.", { count: votes.length, low: Math.min(...votes), high: Math.max(...votes) }));
  if (run.dissent !== null) parts.push(t("The dissent came from the {title} at {p}%.", { title: t(run.dissent.title), p: run.dissent.p }));
  /* Chinese sentences run on without a space. */
  return <>{parts.join(t.locale === "zh-CN" ? "" : " ")}</>;
}

function RunCard({ run, data }: { run: DeskRunView; data: DeskResponse }) {
  const t = useT();
  const now = useSecond();
  const seats = [...new Set(run.turns.map((turn) => turn.seat))];
  const working = run.stage !== "done" && run.stage !== "failed";
  const answered = new Set(run.turns.filter((turn) => turn.round === (run.stage === "review" ? "review" : "independent")).map((turn) => turn.seat));
  const voters = data.seats.filter((seat) => seat.seated && seat.votes);
  const settleIn = now === null ? null : Date.parse(run.resolvesAt) - now;
  return (
    <Card
      title={t("{market}, {horizon}", { market: marketLabel(run.market), horizon: horizonText(t, run.horizon) })}
      right={<span className="type-label shrink-0 text-text-muted">{now !== null && formatRelativeTime(run.createdAt, now, t.locale)}</span>}
    >
      <p className="type-data-sm text-text-primary">
        {t("Will it be true? {market} closes above {price} at {time} UTC.", {
          market: marketLabel(run.market),
          price: formatPriceUsd(run.startPrice),
          time: statementTime(Date.parse(run.resolvesAt)),
        })}
      </p>
      {run.note !== null && <p className="type-label text-text-muted">{t("Your note: {note}", { note: run.note })}</p>}
      <Stepper run={run} />

      {working && (run.stage === "independent" || run.stage === "review") && (
        <ul className="flex flex-wrap gap-1.5" aria-label={t("Members")}>
          {voters.map((seat) => (
            <li key={seat.id} className={cn("type-label rounded-chip border px-2 py-0.5", answered.has(seat.id) ? "border-border-strong text-text-primary" : "border-border-subtle text-text-muted")}>
              {t(seat.title)}
              {` · ${answered.has(seat.id) ? t("answered") : t("working")}`}
            </li>
          ))}
        </ul>
      )}
      {run.stage === "failed" && <Problem text={run.error === null ? t("The desk stopped partway.") : t(run.error)} />}

      {run.pFinal !== null && (
        <div className="flex flex-col gap-1 rounded-card border border-border-subtle bg-surface-base p-3">
          <span className="type-eyebrow text-text-muted">{t("The desk")}</span>
          <span className={cn("type-h1 tabular-nums", pctTone(run.pFinal))}>{run.pFinal}%</span>
          <span className="type-label text-text-muted">
            {t("that it closes higher")}
            {run.pIndependent !== null && run.pIndependent !== run.pFinal && <> · {t("{p}% before review", { p: run.pIndependent })}</>}
            {run.spread !== null && <> · {t("members {spread} points apart", { spread: Math.round(run.spread) })}</>}
          </span>
          {run.dissent !== null && (
            <span className="type-label text-text-secondary">
              {t("Dissent: the {title} at {p}%", { title: t(run.dissent.title), p: run.dissent.p })}
            </span>
          )}
        </div>
      )}

      {run.memo !== null && (
        <div className="flex flex-col gap-1">
          <h3 className="type-eyebrow text-text-muted">{run.memoBy === "code" ? t("The desk's summary") : t("The chair's memo")}</h3>
          <p className="type-body-sm text-text-secondary">{run.memoBy === "code" ? <CodeMemo run={run} /> : run.memo}</p>
        </div>
      )}

      {run.stage === "done" && (
        <p className="type-label text-text-muted">
          {run.status === "open"
            ? settleIn === null
              ? t("Settles on Hyperliquid's one-minute close.")
              : t("Settles in {time} on Hyperliquid's one-minute close.", { time: untilText(settleIn, t) })
            : run.status === "void"
              ? t("Void: Hyperliquid had no price for that minute, so it does not count.")
              : run.status === "up"
                ? t("Closed at {price}: higher. Every forecast in this run is now scored.", { price: formatPriceUsd(run.settledPrice) })
                : t("Closed at {price}: not higher. Every forecast in this run is now scored.", { price: formatPriceUsd(run.settledPrice) })}
        </p>
      )}

      {seats.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-border-subtle pt-3">
          <h3 className="type-eyebrow text-text-muted">{t("The members")}</h3>
          <ul className="flex flex-col divide-y divide-border-subtle">
            {seats.map((seat) => (
              <MemberRow key={seat} turns={run.turns.filter((turn) => turn.seat === seat)} />
            ))}
          </ul>
        </div>
      )}

      {run.facts.length > 0 && (
        <details className="border-t border-border-subtle pt-3">
          <summary className="type-label cursor-pointer text-text-secondary hover:text-text-primary">{t("The fact sheet every member read")}</summary>
          <ul className="type-label mt-2 flex list-disc flex-col gap-0.5 pl-5 text-text-muted">
            {run.facts.map((line, index) => (
              <li key={index}>{t(line.template, line.values)}</li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}

/* ---- the scoreboard ---- */

function Scoreboard({ data }: { data: DeskResponse }) {
  const t = useT();
  const rows = data.scoreboard;
  const desk = rows.find((row) => row.title === DESK_ROW);
  const best = rows.find((row) => row.title !== DESK_ROW);
  return (
    <Card
      title={t("Scoreboard")}
      right={
        <InfoTip
          text={t(
            "Brier score: the squared distance between a forecast and what happened. 0 is perfect; always saying 50% scores 0.250. Lower is better. It counts every settled call, across everyone who has convened the desk.",
          )}
        />
      }
    >
      {rows.length === 0 ? (
        <div className="flex flex-col gap-0.5">
          <p className="type-body-sm text-text-primary">{t("No settled calls yet.")}</p>
          <p className="type-label text-text-muted">{t("Each call is scored when the market settles it, and the board fills in.")}</p>
        </div>
      ) : (
        <>
          {desk !== undefined && best !== undefined && desk.brier !== null && best.brier !== null && (
            <p className="type-body-sm text-text-secondary">
              {desk.brier < best.brier
                ? t("The desk is beating its best member: {desk} against {best}.", { desk: desk.brier.toFixed(3), best: best.brier.toFixed(3) })
                : t("The best member, the {title}, is ahead of the desk: {best} against {desk}.", {
                    title: t(best.title),
                    best: best.brier.toFixed(3),
                    desk: desk.brier.toFixed(3),
                  })}
              {desk.independentBrier !== null &&
                (desk.brier < desk.independentBrier
                  ? ` ${t("The review round is helping.")}`
                  : desk.brier > desk.independentBrier
                    ? ` ${t("So far the review round is not helping.")}`
                    : "")}
            </p>
          )}
          <ol className="flex flex-col divide-y divide-border-subtle rounded-card border border-border-subtle">
            {rows.map((row, index) => (
              <li key={row.key} className={cn("grid grid-cols-[1.5rem_minmax(0,1fr)_auto_auto] items-baseline gap-3 px-2.5 py-1.5", row.title === DESK_ROW && "bg-surface-hover")}>
                <span className="type-data-sm text-text-muted">{index + 1}</span>
                <span className="type-data-sm min-w-0 truncate text-text-primary">
                  {t(row.title)}
                  {row.model !== null && <span className="type-label text-text-muted"> · {row.model}</span>}
                </span>
                <span className="type-label text-text-muted">{row.settled}</span>
                <span className="type-data-sm text-right tabular-nums text-text-primary">{row.brier?.toFixed(3)}</span>
              </li>
            ))}
            <li className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto_auto] items-baseline gap-3 px-2.5 py-1.5">
              <span />
              <span className="type-label text-text-muted">{t("Always saying 50%")}</span>
              <span />
              <span className="type-data-sm text-right tabular-nums text-text-muted">0.250</span>
            </li>
          </ol>
        </>
      )}
    </Card>
  );
}

/* ---- the seats and the procedure ---- */

const PROCEDURE = [
  msg("One fact sheet, built by code from Hyperliquid, for every member. A member that cites a number not on it is flagged and its reasoning withheld."),
  msg("The chair gives each member an assignment through its lens, so the work is divided, not repeated."),
  msg("Independent views first, in parallel: nobody sees anyone else's, so nobody anchors on the loudest voice."),
  msg("One review round on anonymised views — Member A, Member B — so an argument is weighed on its merits, not its lab."),
  msg("The vote is pooled by code, weighted by each seat's measured accuracy. No model can overrule the arithmetic."),
  msg("The chair writes the memo and must give the dissent its strongest form."),
  msg("Every forecast is scored when the market settles it, and the scoreboard shows whether the committee beats its best member."),
] as const;

function SeatRow({ seat }: { seat: DeskResponse["seats"][number] }) {
  const t = useT();
  return (
    <li className="flex flex-col gap-0.5 py-2.5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className={cn("type-body-sm font-medium", seat.seated ? "text-text-primary" : "text-text-muted")}>
          {t(seat.title)}
          {!seat.votes && <span className="type-label font-normal text-text-muted"> · {t("does not vote")}</span>}
        </span>
        <span className="type-label shrink-0 text-text-muted">
          {seat.lab} · {seat.tier === "free" ? t("free tier") : t("paid tier")}
        </span>
      </div>
      <span className={cn("type-mono-addr break-all", seat.seated ? "text-text-secondary" : "text-text-muted")}>{seat.seated ? seat.model : t("Empty on this deployment")}</span>
      <span className="type-label text-text-secondary">{t(seat.lens)}</span>
    </li>
  );
}

function Seats({ data }: { data: DeskResponse }) {
  const t = useT();
  /* The chair runs the process and holds no vote; it is set apart from the members who do. */
  const chairs = data.seats.filter((seat) => !seat.votes);
  const members = data.seats.filter((seat) => seat.votes);
  const seated = members.filter((seat) => seat.seated).length;
  return (
    <Card
      title={t("Who sits at the desk")}
      right={<span className="type-label shrink-0 text-text-muted">{seated === 1 ? t("1 voting member") : t("{count} voting members", { count: seated })}</span>}
    >
      {chairs.length > 0 && (
        <ul aria-label={t("Chair")} className="flex flex-col rounded-card border border-border-subtle bg-surface-base px-3 py-2.5">
          {chairs.map((seat) => (
            <SeatRow key={seat.id} seat={seat} />
          ))}
        </ul>
      )}
      {members.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h3 className="type-eyebrow text-text-muted">{t("Voting members")}</h3>
          <ul className="flex flex-col divide-y divide-border-subtle">
            {members.map((seat) => (
              <SeatRow key={seat.id} seat={seat} />
            ))}
          </ul>
        </div>
      )}
      <details className="border-t border-border-subtle pt-3">
        <summary className="type-label cursor-pointer text-text-secondary hover:text-text-primary">{t("How the desk works")}</summary>
        <ol className="type-body-sm mt-2 flex list-decimal flex-col gap-1 pl-5 text-text-secondary">
          {PROCEDURE.map((step) => (
            <li key={step}>{t(step)}</li>
          ))}
        </ol>
      </details>
    </Card>
  );
}

export function DeskView() {
  const t = useT();
  const auth = useElyraAuth();
  const feed = useDesk();
  const [focus, setFocus] = useState<string | null>(null);

  if (!auth.ready || (feed.signedIn && feed.loading && feed.data === null)) return <SkeletonRows rows={6} />;
  if (!feed.signedIn) {
    return (
      <EmptyState
        icon={Users}
        title={t("Sign in to convene the desk")}
        body={t("A committee of AI models from different labs forecasts one market question together and is scored on it. Words only — it never trades.")}
        action={
          <Button size="sm" variant="accent" onClick={auth.login}>
            {t("Sign in")}
          </Button>
        }
      />
    );
  }
  const data = feed.data;
  if (data === null) return <EmptyState icon={Users} title={t("The desk is unavailable")} body={feed.error ?? t("It will try again shortly.")} />;
  const shown = data.runs.find((run) => run.id === focus) ?? data.runs[0] ?? null;

  return (
    <div className="flex flex-col gap-3">
      <Convene data={data} feed={feed} onConvened={setFocus} />
      {shown !== null && <RunCard key={shown.id} run={shown} data={data} />}
      {data.runs.length > 1 && (
        <Card title={t("Earlier sessions")}>
          <ul className="flex flex-col divide-y divide-border-subtle">
            {data.runs.map((run) => (
              <li key={run.id}>
                <button
                  type="button"
                  onClick={() => setFocus(run.id)}
                  aria-current={run.id === shown?.id ? "true" : undefined}
                  className={cn("flex w-full items-baseline justify-between gap-2 py-1.5 text-left", run.id === shown?.id ? "text-text-primary" : "text-text-secondary hover:text-text-primary")}
                >
                  <span className="type-data-sm min-w-0 truncate">
                    {marketLabel(run.market)} · {horizonText(t, run.horizon)}
                  </span>
                  <span className="type-label shrink-0 text-text-muted">
                    {run.pFinal === null ? (run.stage === "failed" ? t("Stopped") : t("In session")) : `${run.pFinal}%`}
                    {run.status === "up" ? ` · ${t("higher")}` : run.status === "down" ? ` · ${t("not higher")}` : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Scoreboard data={data} />
      <Seats data={data} />
    </div>
  );
}
