"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, Check, ExternalLink, Loader2 } from "lucide-react";
import { SwapDialog } from "@/components/assets/SwapDialog";
import { LiveReceipt } from "@/components/exitWatch/Receipt";
import { useElyraAuth } from "@/components/providers/PrivyClientProvider";
import { InfoTip } from "@/components/shell/RouteDrawer";
import { Button } from "@/components/ui/Button";
import { formatTokenAmount, groupDigits, positionLabel, sharesLabel } from "@/lib/exitWatch/present";
import { exactAmount, saleable, type SaleSelection } from "@/lib/exitWatch/sale";
import type { ExitStep, SealedExitCheck } from "@/lib/exitWatch/types";
import { useT } from "@/lib/i18n/client";
import { txExplorerUrl } from "@/lib/solana/address";
import { useAuthedFetch } from "@/lib/useAuthedFetch";

/* ---------------------------------------------------------------------------
   Sell a size: "Review swap" on each size of a holding's check that Jupiter
   quoted, within tolerance or over it.

   It opens Elyra's own swap dialog, the one used everywhere else, filled
   with that exact size into USDC. First the server records the selection
   from the check it sealed for this account and reads the wallet again
   (POST /api/exit-watch/sales); then the dialog's quote is a fresh order
   for the wallet, with every acknowledgement and check it always asks, and
   the person signs it there. The check's figures are context only.

   A sample's quantity is illustrative: it is read-only, and says how to
   review a real holding instead.
--------------------------------------------------------------------------- */

const MASK = "▒▒▒▒▒▒";

type Problem = { code: string; error: string; available: string | null };

function problemText(problem: Problem, unit: string, decimals: number, t: ReturnType<typeof useT>): string {
  switch (problem.code) {
    case "stale_check":
      return t("This check is more than 30 minutes old. Run it again to review a sale.");
    case "balance_changed":
      return problem.available === null || problem.available === "0"
        ? t("Your wallet no longer holds this token. Run the check again.")
        : t("Your wallet can no longer sell this size in one swap. It can sell {available} {token} now. Run the check again.", {
            available: formatTokenAmount(exactAmount(problem.available, decimals), decimals),
            token: unit,
          });
    case "invalid_seal":
    case "invalid_check":
    case "too_large":
      return t("This check couldn't be confirmed as Elyra's own result. Run it again.");
    case "sample":
      return t("Sample quantities are read-only. Check a holding in your wallet to review a sale.");
    case "not_saleable":
      return t("Only a size Jupiter quoted in this check can be reviewed for sale.");
    case "unconfigured":
      return t("Reviewing a sale from a check isn't available on this server yet.");
    case "rate_limited":
      return t("Too many reviews at once. Try again in a minute.");
    case "unauthorized":
      return t("Sign in to review a sale.");
    case "no_wallet":
      return t("This account has no Solana wallet to sell from.");
    case "balance_unavailable":
    case "chain_unavailable":
    case "unavailable":
    case "network":
      return t("Your wallet couldn't be read just now. Try again shortly.");
    default:
      return t("This sale couldn't be set up. Nothing was sent.");
  }
}

export function SellSize({ check, masked }: { check: SealedExitCheck; masked: boolean }) {
  const t = useT();
  const auth = useElyraAuth();
  const send = useAuthedFetch();
  const [opening, setOpening] = useState<string | null>(null);
  const [problem, setProblem] = useState<(Problem & { amount: string }) | null>(null);
  const [selection, setSelection] = useState<SaleSelection | null>(null);
  const [sent, setSent] = useState<{ signature: string; amount: string; orderId: string | null } | null>(null);
  const unit = positionLabel(check.position);
  const decimals = check.position.decimals;

  if (check.position.kind === "sample") {
    return (
      <Section>
        <p className="type-body-sm text-text-secondary">
          {t("Sample quantities are read-only. To review a sale, check a holding in your wallet.")}
        </p>
        <Link
          href="/exit-watch?tab=wallet"
          scroll={false}
          className="type-label self-start text-text-secondary underline-offset-2 hover:text-text-primary hover:underline"
        >
          {t("Your wallet")}
        </Link>
      </Section>
    );
  }
  if (!auth.authenticated) return null;

  const rows = check.steps.filter(saleable);

  const review = async (step: ExitStep) => {
    setProblem(null);
    if (check.seal === null) {
      setProblem({ code: "unconfigured", error: "", available: null, amount: step.amount });
      return;
    }
    if (typeof check.seal !== "string") {
      setProblem({ code: "unavailable", error: "", available: null, amount: step.amount });
      return;
    }
    setOpening(step.amount);
    try {
      const response = await send("/api/exit-watch/sales", {
        method: "POST",
        cache: "no-store",
        body: JSON.stringify({ check, seal: check.seal, amount: step.amount }),
      });
      const json = (await response.json().catch(() => null)) as { selection?: SaleSelection; error?: string; code?: string; available?: string } | null;
      if (response.ok && json?.selection !== undefined) setSelection(json.selection);
      else setProblem({ code: json?.code ?? "upstream", error: json?.error ?? "", available: json?.available ?? null, amount: step.amount });
    } catch {
      setProblem({ code: "network", error: "", available: null, amount: step.amount });
    } finally {
      setOpening(null);
    }
  };

  return (
    <Section>
      <p className="type-body-sm text-text-secondary">
        {t("Review swap opens Elyra's swap with that size, sold into USDC. It reads your balance again and asks Jupiter for a fresh order for your wallet; that order, not this check, is what you approve and sign.")}
      </p>

      {sent !== null && (
        <div className="flex flex-col gap-1.5 rounded-card border border-positive/40 bg-positive-bg px-3 py-2.5" aria-live="polite">
          <p className="type-label flex items-center gap-1.5 text-positive">
            <Check size={13} strokeWidth={2} aria-hidden />
            {t("Sale sent: {size} {token}", { size: masked ? MASK : formatTokenAmount(exactAmount(sent.amount, decimals), decimals), token: unit })}
          </p>
          <p className="type-label text-text-secondary">{t("Exit Watch kept its signature to check what you received. Run the check again to see what is left.")}</p>
          {sent.orderId === null && (
            <a
              href={txExplorerUrl(sent.signature)}
              target="_blank"
              rel="noopener noreferrer"
              className="type-label inline-flex items-center gap-1.5 self-start text-text-secondary hover:text-text-primary"
            >
              <ExternalLink size={12} aria-hidden />
              {t("View on explorer")}
            </a>
          )}
        </div>
      )}
      {sent !== null && sent.orderId !== null && <LiveReceipt orderId={sent.orderId} signature={sent.signature} masked={masked} />}

      {rows.length === 0 ? (
        <p className="type-body-sm text-text-secondary">{t("Jupiter quoted none of these sizes, so there is nothing to review.")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-subtle rounded-card border border-border-subtle">
          {rows.map((step) => (
            <li key={step.amount} className="flex flex-col gap-2 px-3 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-col">
                  <span className="type-data-sm text-text-primary tabular-nums">
                    {sharesLabel(step.percents)} · {masked ? MASK : formatTokenAmount(step.amountDecimal, decimals)} {unit}
                  </span>
                  <span className="type-label text-text-muted tabular-nums">
                    {t("About {usdc} USDC in this check", {
                      usdc: masked || step.quote === null ? MASK : groupDigits(exactAmount(step.quote.outAmount, check.output.decimals)),
                    })}
                  </span>
                </div>
                <Button size="sm" variant="quiet" disabled={opening !== null} onClick={() => void review(step)} aria-label={t("Review swap: {share} of your {token}", { share: sharesLabel(step.percents), token: unit })}>
                  {opening === step.amount ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <ArrowLeftRight size={14} strokeWidth={1.5} aria-hidden />}
                  {t("Review swap")}
                </Button>
              </div>
              {problem !== null && problem.amount === step.amount && (
                <p role="alert" className="type-label text-negative">
                  {problemText(problem, unit, decimals, t)}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {selection !== null && (
        <SwapDialog
          address={auth.solanaAddress}
          initialFrom={selection.swap.from}
          initialTo="USDC"
          initialAmount={selection.swap.amount}
          exitWatch={selection}
          onClose={() => setSelection(null)}
          onExecuted={(signature, sale) => setSent({ signature, amount: selection.amount, orderId: sale?.orderId ?? null })}
        />
      )}
    </Section>
  );
}

function Section({ children }: { children: React.ReactNode }) {
  const t = useT();
  return (
    <section className="flex flex-col gap-3 rounded-card border border-border-subtle bg-surface-raised p-3" aria-labelledby="exit-watch-sell-title">
      <h3 id="exit-watch-sell-title" className="type-label flex items-center gap-1.5 text-text-secondary">
        <ArrowLeftRight size={13} strokeWidth={1.5} aria-hidden />
        {t("Sell a size")}
        <InfoTip
          text={t(
            "The check's quotes are indicative: Jupiter answered without a wallet named. A sale is a new order built for your wallet in Elyra's swap, after your balance is read again, and you sign it there. Exit Watch keeps that order and its signature so what you received can be checked.",
          )}
        />
      </h3>
      {children}
    </section>
  );
}
