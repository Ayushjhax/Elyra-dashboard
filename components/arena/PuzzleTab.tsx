"use client";

import { useId, useRef, useState } from "react";
import { Swords } from "lucide-react";
import { Problem, ShareLine, Stats, TabTitle, rating } from "@/components/arena/parts";
import { PuzzleChart } from "@/components/arena/PuzzleChart";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { CONFIDENCE_MAX, CONFIDENCE_MIN, HIDDEN_BARS, nextRating } from "@/lib/arena/puzzle";
import type { PuzzleView } from "@/lib/arena/types";
import type { ArenaFeed } from "@/lib/arena/useArena";
import { marketFor } from "@/lib/autotrade/rules";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   Play: the daily chart puzzle — one real chart a day, the same for everyone,
   scored on calibration.

   Two dates, never confused: the puzzle's edition (today, UTC) is shown; the
   chart's own market and moment in history stay hidden until the answer is
   accepted, along with what came next. The answer is the server's to accept
   once — a second press while the first is in flight sends nothing, and a
   return to the tab shows the answered state from the server.

   The confidence slider runs over the server's own range
   (CONFIDENCE_MIN–CONFIDENCE_MAX), and what is at stake at the chosen
   confidence is the rating rule itself (nextRating), not a description of it.
--------------------------------------------------------------------------- */

const signed = (value: number) => `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(1)}`;

export function PuzzleTab({ puzzle, error, feed }: { puzzle: PuzzleView | null; error: string | null; feed: ArenaFeed }) {
  const t = useT();
  const id = useId();
  const [direction, setDirection] = useState<"up" | "down" | null>(null);
  const [confidence, setConfidence] = useState(60);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (puzzle === null) {
    return <EmptyState icon={Swords} title={t("No puzzle right now")} body={error ?? t("Today's chart is being prepared. Try again shortly.")} />;
  }
  const answer = puzzle.answer;
  const reveal = puzzle.reveal;
  const vsBot = puzzle.rating - puzzle.bots.momentum;
  const gain = nextRating(puzzle.rating, confidence, true) - puzzle.rating;
  const loss = nextRating(puzzle.rating, confidence, false) - puzzle.rating;

  const lockIn = () => {
    if (direction === null || sending.current) return;
    sending.current = true;
    setBusy(true);
    setProblem(null);
    void feed
      .write("/api/arena/puzzle", "POST", { direction, confidence })
      .then((result) => setProblem(result.error))
      .finally(() => {
        sending.current = false;
        setBusy(false);
      });
  };

  return (
    <div className="flex flex-col gap-4">
      <TabTitle title={t("Puzzle #{number}", { number: puzzle.number })} right={<span className="type-data-sm shrink-0 text-text-secondary">{t("Edition {date} UTC", { date: puzzle.date })}</span>} />
      <h3 className="type-h2 text-text-primary">{t("Higher or lower in {hours} hours?", { hours: HIDDEN_BARS })}</h3>

      <div className="flex flex-col gap-1.5">
        <PuzzleChart visible={puzzle.visible} reveal={reveal?.bars ?? null} />
        <p className="type-label text-text-muted">
          {reveal === null
            ? t("A real chart, prices rebased to 100. The market and its date are hidden until you lock in; the shaded region is the next {hours} hours.", { hours: HIDDEN_BARS })
            : t("It was {market}, to {when} UTC.", {
                market: marketFor(reveal.market)?.label ?? reveal.market,
                when: new Date(reveal.endsAt).toISOString().slice(0, 16).replace("T", " "),
              })}
        </p>
      </div>

      {answer === null ? (
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            lockIn();
          }}
        >
          <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("Direction")}>
            {(["up", "down"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={direction === option}
                onClick={() => setDirection(option)}
                className={cn(
                  "type-body h-11 rounded-control border font-medium transition-colors duration-[var(--dur-fast)] ease-brand",
                  direction === option ? "border-border-accent bg-surface-active text-text-primary" : "border-border-strong bg-surface-base text-text-primary hover:bg-surface-hover",
                )}
              >
                {option === "up" ? t("Higher") : t("Lower")}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor={`${id}-confidence`} className="type-body text-text-primary">
              {t("Confidence: {confidence}%", { confidence })}
            </label>
            <input
              id={`${id}-confidence`}
              type="range"
              min={CONFIDENCE_MIN}
              max={CONFIDENCE_MAX}
              step={1}
              value={confidence}
              aria-valuetext={t("{confidence}%", { confidence })}
              aria-describedby={`${id}-stake`}
              onChange={(event) => setConfidence(Number(event.target.value))}
              className="h-6 w-full accent-[var(--accent)]"
            />
            <p id={`${id}-stake`} className="type-label text-text-secondary">
              {t("{min}% never moves your rating. High confidence gains a little when right and costs a lot when wrong.", { min: CONFIDENCE_MIN })}{" "}
              <span className="tabular-nums text-text-primary">
                {t("At {confidence}%: right {gain}, wrong {loss}.", { confidence, gain: signed(gain), loss: signed(loss) })}
              </span>
            </p>
          </div>

          <div className="flex flex-col items-start gap-1.5">
            <Button type="submit" variant="accent" className="disabled:bg-surface-hover" disabled={busy || direction === null} aria-busy={busy || undefined} aria-describedby={direction === null ? `${id}-need` : undefined}>
              {busy ? t("Locking in…") : t("Lock in")}
            </Button>
            {direction === null && (
              <p id={`${id}-need`} className="type-label text-text-muted">
                {t("Choose higher or lower first.")}
              </p>
            )}
          </div>
          <Problem text={problem} />
        </form>
      ) : (
        <div className="flex flex-col gap-3">
          <p className={cn("type-h2", answer.correct ? "text-positive" : "text-negative")}>
            {answer.correct ? t("Correct") : t("Wrong")} — {reveal?.outcome === "up" ? t("it rose") : t("it fell")} {Math.abs(reveal?.changePct ?? 0).toFixed(2)}%
          </p>
          <p className="type-body-sm text-text-secondary">
            {answer.direction === "up"
              ? t("You said higher at {confidence}%.", { confidence: answer.confidence })
              : t("You said lower at {confidence}%.", { confidence: answer.confidence })}{" "}
            <span className="tabular-nums text-text-primary">{t("Rating {ratingBefore} → {ratingAfter}", { ratingBefore: rating(answer.ratingBefore), ratingAfter: rating(answer.ratingAfter) })}</span>
          </p>
          <ShareLine text={answer.share} label={t("Copy your result")} />
        </div>
      )}

      <Stats
        items={[
          [t("Rating"), rating(puzzle.rating)],
          [t("Streak"), puzzle.streak === 1 ? t("1 day") : t("{count} days", { count: puzzle.streak })],
          [t("Played"), String(puzzle.played)],
        ]}
      />

      <div className="flex flex-col gap-1.5">
        <h3 className="type-eyebrow text-text-muted">{t("Beat the bot")}</h3>
        <p className="type-body-sm text-text-secondary">
          {t("Coin-flip bot {coinFlip} · Momentum bot {momentum}", { coinFlip: rating(puzzle.bots.coinFlip), momentum: rating(puzzle.bots.momentum) })}
          {puzzle.bots.momentumToday !== null && (
            <>
              {" "}
              {puzzle.bots.momentumToday.direction === "up"
                ? t("(today it said higher at {confidence}%)", { confidence: puzzle.bots.momentumToday.confidence })
                : t("(today it said lower at {confidence}%)", { confidence: puzzle.bots.momentumToday.confidence })}
            </>
          )}
        </p>
        <p className="type-label text-text-muted">
          {puzzle.played === 0
            ? t("Play to get a rating to compare.")
            : vsBot >= 0
              ? t("You are {vsBot} ahead of the momentum bot.", { vsBot: rating(vsBot) })
              : t("The momentum bot is {value} ahead of you.", { value: rating(-vsBot) })}
        </p>
      </div>
    </div>
  );
}
