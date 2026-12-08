"use client";

import { Check, X } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { Tip } from "@/components/shell/RouteDrawer";
import { statusWord } from "@/components/exitWatch/ExitCurve";
import type { ExitStep } from "@/lib/exitWatch/types";
import { bpsAsPercent, formatBps, formatTokenAmount, formatTolerance, isAboveReference, sharesLabel, toNumber } from "@/lib/exitWatch/present";
import { formatUsd } from "@/lib/format";
import { useT } from "@/lib/i18n/client";
import { msg } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   Every tested size, in exact numbers: the shares it stands for, the tokens
   sold, CoinGecko's value for them, the USDC Jupiter quoted (to the base
   unit), the shortfall and the dollar difference.

   Three columns always fit a phone — size, quote, shortfall — and the rest
   join as the column widens (container queries; minWidth is the three):
   CoinGecko's value from the route's default width, tokens and the dollar
   difference when it is dragged wider.
   A size with no quote says why in the shortfall column, in words.
--------------------------------------------------------------------------- */

/** The shortfall cell: the figure and whether it passes, or the reason there is none. */
export function ShortfallCell({ step, toleranceBps }: { step: ExitStep; toleranceBps: string }) {
  const t = useT();
  if (step.status !== "quoted") return <span className="text-text-muted">{statusWord(step, t)}</span>;
  if (step.shortfallBps === null) {
    return (
      <Tip openOnTap label={t("CoinGecko has no usable price for this token, so the quote cannot be compared with a reference.")}>
        <span tabIndex={0} className="text-text-muted underline decoration-dotted underline-offset-2">
          {t("No reference")}
        </span>
      </Tip>
    );
  }
  const above = isAboveReference(step);
  const within = step.withinTolerance === true;
  return (
    <Tip
      openOnTap
      label={
        above
          ? t("Jupiter's quote is worth {pct}% more than CoinGecko's value for these tokens.", { pct: bpsAsPercent(step.shortfallBps) })
          : t("{pct}% below CoinGecko's value. Tolerance {value} bps.", { pct: bpsAsPercent(step.shortfallBps), value: formatTolerance(toleranceBps) })
      }
    >
      <span tabIndex={0} className="inline-flex items-center justify-end gap-1.5">
        <span className={cn("tabular-nums", above && "text-positive")}>
          {above ? t("+{value} bps", { value: formatBps(step.shortfallBps) }) : t("{value} bps", { value: formatBps(step.shortfallBps) })}
        </span>
        {within ? (
          <Check size={13} strokeWidth={2} aria-hidden className="text-text-secondary" />
        ) : (
          <X size={13} strokeWidth={2} aria-hidden className="text-negative" />
        )}
        <span className="sr-only">{within ? t("Within tolerance") : t("Over tolerance")}</span>
      </span>
    </Tip>
  );
}

/** Figures hidden by the balances toggle, for a holding. Ratios stay: they say nothing about size. */
const MASK = "▒▒▒▒▒▒";

export function ExitTable({
  steps,
  decimals,
  outputDecimals,
  unit,
  toleranceBps,
  masked = false,
}: {
  steps: ExitStep[];
  decimals: number;
  /** USDC's decimals: every quote is printed to its base unit, so the column lines up and nothing is rounded away. */
  outputDecimals: number;
  unit: string;
  toleranceBps: string;
  masked?: boolean;
}) {
  const t = useT();
  const columns: Column<ExitStep>[] = [
    { key: "size", header: msg("Size"), width: "56px", render: (step) => <span className="tabular-nums">{sharesLabel(step.percents)}</span> },
    {
      key: "tokens",
      header: msg("Tokens sold"),
      align: "right",
      width: "112px",
      className: "hidden @[34rem]:table-cell",
      render: (step) =>
        masked ? (
          <span className="text-text-muted">{MASK}</span>
        ) : (
          <span className="tabular-nums" title={`${step.amountDecimal} ${unit}`}>
            {formatTokenAmount(step.amountDecimal, decimals)}
          </span>
        ),
    },
    {
      key: "reference",
      header: msg("Reference value"),
      align: "right",
      width: "100px",
      className: "hidden @[24rem]:table-cell",
      render: (step) =>
        step.referenceUsd === null || masked ? (
          <span className="text-text-muted">{masked && step.referenceUsd !== null ? MASK : "—"}</span>
        ) : (
          <span className="tabular-nums" title={`$${step.referenceUsd}`}>
            {formatUsd(toNumber(step.referenceUsd) ?? 0)}
          </span>
        ),
    },
    {
      key: "quote",
      header: msg("Quote (USDC)"),
      align: "right",
      width: "120px",
      render: (step) =>
        step.quote === null || masked ? (
          <span className="text-text-muted">{masked && step.quote !== null ? MASK : "—"}</span>
        ) : (
          <span className="tabular-nums" title={t("{value} USDC, exactly as quoted", { value: step.quote.outAmountDecimal })}>
            {(toNumber(step.quote.outAmountDecimal) ?? 0).toLocaleString("en-US", { minimumFractionDigits: outputDecimals, maximumFractionDigits: outputDecimals })}
          </span>
        ),
    },
    {
      key: "difference",
      header: msg("Difference"),
      align: "right",
      width: "96px",
      className: "hidden @[42rem]:table-cell",
      render: (step) =>
        step.differenceUsd === null || masked ? (
          <span className="text-text-muted">{masked && step.differenceUsd !== null ? MASK : "—"}</span>
        ) : (
          <span className={cn("tabular-nums", Number(step.differenceUsd) < 0 && "text-positive")} title={`$${step.differenceUsd}`}>
            {Number(step.differenceUsd) < 0 ? `+${formatUsd(Math.abs(Number(step.differenceUsd)))}` : `-${formatUsd(Number(step.differenceUsd))}`}
          </span>
        ),
    },
    {
      key: "shortfall",
      header: msg("Shortfall"),
      align: "right",
      width: "104px",
      render: (step) => <ShortfallCell step={step} toleranceBps={toleranceBps} />,
    },
  ];
  return (
    <div className="@container -mx-4 @max-[340px]:-mx-3">
      <DataTable columns={columns} rows={steps} getRowKey={(step) => step.amount} caption={msg("Exit check, every tested size")} minWidth={56 + 120 + 104} />
    </div>
  );
}
