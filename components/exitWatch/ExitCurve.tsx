"use client";

import { useId, useMemo, useRef, useState } from "react";
import type { ExitStep } from "@/lib/exitWatch/types";
import { formatBps, formatTokenAmount, formatTolerance, isAboveReference, sharesLabel } from "@/lib/exitWatch/present";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   The exit curve: estimated shortfall, in basis points, at each tested share
   of the position.

   One series, on a proportional axis (a quarter of the position sits a
   quarter of the way along), so the shape is the story: how much more it
   costs to leave as the size grows. The tolerance is a dashed reference line
   and zero a hairline; a point below zero is a quote above CoinGecko's
   price, and the plot says so in words beneath the line.

   Within or over tolerance is never colour alone — Sage and Clay are too
   close for a colour-blind reader (validated: ΔE 3.3 deutan) — so a passing
   point is filled and a failing one hollow, the largest passing point is
   labelled, and the table beside the chart says it in words. A size Jupiter
   could not price is no point at all and breaks the line, rather than being
   drawn as if it were known. Text stays in text tokens; only marks carry
   colour (NavChart's rule).
--------------------------------------------------------------------------- */

const WIDTH = 600;
const HEIGHT = 200;
const PAD = { top: 14, bottom: 14, left: 8, right: 8 };

interface Point {
  step: ExitStep;
  share: number;
  bps: number | null;
  x: number;
  y: number | null;
}

export function ExitCurve({
  steps,
  toleranceBps,
  passingAmount,
  decimals,
  unit,
  masked = false,
  className,
}: {
  steps: readonly ExitStep[];
  toleranceBps: string;
  /** The passing size's base units, to label it. */
  passingAmount: string | null;
  decimals: number;
  /** The token's label, for the readout: "WIF". */
  unit: string;
  /** Hide token amounts in the readout (the balances toggle, for a holding). */
  masked?: boolean;
  className?: string;
}) {
  const t = useT();
  const titleId = useId();
  const frame = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const tolerance = Number(toleranceBps);

  const geometry = useMemo(() => {
    const shareOf = (step: ExitStep) => Math.max(...step.percents);
    const known = steps.filter((step) => step.shortfallBps !== null).map((step) => Number(step.shortfallBps));
    if (known.length === 0) return null;
    const values = [...known, 0, tolerance];
    const min = Math.min(...values);
    const max = Math.max(...values);
    const pad = (max - min) * 0.1 || 1;
    const lo = min - pad;
    const hi = max + pad;
    const x = (share: number) => PAD.left + (share / 100) * (WIDTH - PAD.left - PAD.right);
    const y = (value: number) => PAD.top + (1 - (value - lo) / (hi - lo)) * (HEIGHT - PAD.top - PAD.bottom);
    const points: Point[] = steps
      .filter((step) => step.amount !== "0")
      .map((step) => {
        const bps = step.shortfallBps === null ? null : Number(step.shortfallBps);
        return { step, share: shareOf(step), bps, x: x(shareOf(step)), y: bps === null ? null : y(bps) };
      });
    /* Consecutive known points join; an unknown one breaks the line. */
    const segments: string[] = [];
    let open: string[] = [];
    for (const point of points) {
      if (point.y === null) {
        if (open.length > 1) segments.push(open.join(" "));
        open = [];
        continue;
      }
      open.push(`${open.length === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`);
    }
    if (open.length > 1) segments.push(open.join(" "));
    return { points, segments, zero: y(0), tolerance: y(tolerance), anyAbove: known.some((value) => value < 0) };
  }, [steps, tolerance]);

  if (geometry === null) {
    return (
      <div className={cn("flex h-40 items-center justify-center rounded-card border border-dashed border-border-subtle", className)}>
        <p className="type-label max-w-[40ch] px-4 text-center text-text-muted">{t("No size has both a quote and a CoinGecko price, so there is no curve to draw.")}</p>
      </div>
    );
  }

  const active = hover === null ? null : (geometry.points[hover] ?? null);
  const onMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = frame.current?.getBoundingClientRect();
    if (box === undefined || box.width === 0 || geometry.points.length === 0) return;
    const at = ((event.clientX - box.left) / box.width) * WIDTH;
    let best = 0;
    geometry.points.forEach((point, index) => {
      if (Math.abs(point.x - at) < Math.abs((geometry.points[best] as Point).x - at)) best = index;
    });
    setHover(best);
  };
  const readout = (point: Point) => {
    if (point.bps === null) return statusWord(point.step, t);
    return isAboveReference(point.step)
      ? t("{value} bps above the reference", { value: formatBps(point.step.shortfallBps as string) })
      : t("{value} bps shortfall", { value: formatBps(point.step.shortfallBps as string) });
  };
  const known = geometry.points.filter((point) => point.bps !== null);
  const summary = known.map((point) => `${sharesLabel(point.step.percents)}: ${readout(point)}`).join("; ");

  return (
    <figure className={cn("flex flex-col gap-1.5", className)} aria-labelledby={titleId}>
      <figcaption id={titleId} className="sr-only">
        {t("Estimated shortfall by share of the position, against a tolerance of {value} bps. {summary}", { value: formatTolerance(toleranceBps), summary })}
      </figcaption>
      <div className="flex min-h-5 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className="type-label text-text-muted">
          {active === null
            ? t("Shortfall by exit size")
            : t("{share} · {amount} {unit}", { share: sharesLabel(active.step.percents), amount: masked ? "▒▒▒▒▒▒" : formatTokenAmount(active.step.amountDecimal, decimals), unit })}
        </span>
        <span className="type-data-sm text-text-primary">{active === null ? t("Tolerance {value} bps", { value: formatTolerance(toleranceBps) }) : readout(active)}</span>
      </div>
      <div
        ref={frame}
        className="relative h-44 touch-none select-none"
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={summary}
      >
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          <line x1={0} x2={WIDTH} y1={geometry.zero} y2={geometry.zero} className="stroke-border-subtle" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <line
            x1={0}
            x2={WIDTH}
            y1={geometry.tolerance}
            y2={geometry.tolerance}
            className="stroke-border-strong"
            strokeWidth={1}
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
          />
          {geometry.segments.map((segment) => (
            <path key={segment} d={segment} fill="none" className="stroke-text-secondary" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          ))}
          {active !== null && <line x1={active.x} x2={active.x} y1={0} y2={HEIGHT} className="stroke-border-strong" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
        </svg>
        {/* Labels and markers are HTML over the stretched SVG, so they keep their shape at any width. */}
        <span className="type-label pointer-events-none absolute right-0 -translate-y-full pb-0.5 text-text-muted" style={{ top: `${(geometry.tolerance / HEIGHT) * 100}%` }}>
          {t("Tolerance")}
        </span>
        {geometry.anyAbove && (
          <span className="type-label pointer-events-none absolute left-0 pt-0.5 text-text-muted" style={{ top: `${(geometry.zero / HEIGHT) * 100}%` }}>
            {t("Below this line, the quote is above the reference")}
          </span>
        )}
        {known.map((point) => {
          const within = point.step.withinTolerance === true;
          const passing = point.step.amount === passingAmount;
          const index = geometry.points.indexOf(point);
          return (
            <span
              key={point.step.amount}
              aria-hidden
              className={cn(
                "pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2",
                passing ? "size-3.5" : "size-2.5",
                within ? "border-surface-raised bg-text-secondary" : "border-negative bg-surface-raised",
                hover === index && "ring-2 ring-border-strong",
              )}
              style={{ left: `${(point.x / WIDTH) * 100}%`, top: `${((point.y as number) / HEIGHT) * 100}%` }}
            />
          );
        })}
        {known
          .filter((point) => point.step.amount === passingAmount)
          .map((point) => (
            /* The curve usually rises left to right, so the clear corners of a point are below-right and above-left: below-right while
               there is room to the right, above-left near the end of the axis. */
            <span
              key="passing"
              className={cn(
                "type-label pointer-events-none absolute whitespace-nowrap rounded-chip bg-surface-panel px-1 text-text-primary",
                point.share >= 75 && "-translate-x-full -translate-y-full",
              )}
              style={{
                left: `calc(${(point.x / WIDTH) * 100}% ${point.share >= 75 ? "- 6px" : "+ 6px"})`,
                top: `calc(${((point.y as number) / HEIGHT) * 100}% ${point.share >= 75 ? "- 6px" : "+ 6px"})`,
              }}
            >
              {t("Largest passing")}
            </span>
          ))}
      </div>
      <div className="relative h-4">
        {geometry.points.map((point) => (
          <span
            key={point.step.amount}
            className={cn(
              "type-label absolute tabular-nums",
              point.bps === null ? "text-text-muted" : "text-text-secondary",
              point.share >= 100 ? "-translate-x-full" : point.share <= 10 ? "" : "-translate-x-1/2",
            )}
            style={{ left: `${(point.x / WIDTH) * 100}%` }}
          >
            {`${point.share}%`}
            {point.bps === null && (
              <>
                <span aria-hidden> –</span>
                <span className="sr-only">{statusWord(point.step, t)}</span>
              </>
            )}
          </span>
        ))}
      </div>
      <p className="type-label flex flex-wrap items-center gap-x-4 gap-y-1 text-text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-full border-2 border-surface-raised bg-text-secondary" />
          {t("Within tolerance")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-full border-2 border-negative bg-surface-raised" />
          {t("Over tolerance")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-0 w-4 border-t border-dashed border-border-strong" />
          {t("Tolerance")}
        </span>
      </p>
    </figure>
  );
}

/** A short word for a size with no curve point. */
export function statusWord(step: Pick<ExitStep, "status">, t: ReturnType<typeof useT>): string {
  switch (step.status) {
    case "zero_size":
      return t("Too small");
    case "below_minimum":
      return t("Below minimum");
    case "no_route":
      return t("No route");
    case "rate_limited":
      return t("Rate-limited");
    case "error":
      return t("Quote failed");
    default:
      return t("No price");
  }
}
