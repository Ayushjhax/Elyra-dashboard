"use client";

import { DoorOpen, Link2, Link2Off } from "lucide-react";
import { COINGECKO_API_URL, COINGECKO_ATTRIBUTION_URL } from "@/components/exitWatch/parts";
import { Button } from "@/components/ui/Button";
import { formatBps, formatTokenAmount, groupDigits, isAboveReference, lamportsAsSol, sharesLabel } from "@/lib/exitWatch/present";
import { exactAmount, type LinkRefusal, type SaleLink, type SaleSelection } from "@/lib/exitWatch/sale";
import { utcTime, watchLabel } from "@/lib/exitWatch/watch";
import { useT } from "@/lib/i18n/client";
import { msg } from "@/lib/i18n/translate";

/* ---------------------------------------------------------------------------
   The swap dialog, opened from an Exit Watch check: what the check
   estimated for this size, and whether the order below is linked to it.

   The check's figure is context — Jupiter's indicative quote with no wallet
   named. The order the dialog shows under it was built for the person's own
   wallet after their balance was read again, and that order is what they
   sign. Changing the size or the token keeps the swap working as an
   ordinary swap; it is then not linked, and this says so.
--------------------------------------------------------------------------- */

/** Why a link was refused, in the reader's words, by code. */
const REFUSAL: Record<LinkRefusal, string> = {
  selection_not_found: msg("This sale is no longer on record. Review it again from Exit Watch."),
  stale_selection: msg("The check behind this sale is more than 30 minutes old. Run it again to review a sale."),
  selection_mismatch: msg("This swap is no longer the size you checked, so it was not linked to Exit Watch."),
  other_wallet: msg("This sale was chosen for a different wallet than the one signed in."),
  balance_changed: msg("Your wallet can no longer sell this size in one swap."),
  balance_unavailable: msg("Your wallet's balance could not be read just now, so nothing was quoted. Try again shortly."),
  quote_mismatch: msg("Jupiter's order was not for exactly this size into USDC, so nothing was offered to sign."),
  unrecorded: msg("Exit Watch could not record this order, so nothing was offered to sign. Try again."),
  unconfigured: msg("Exit Watch sales are not set up on this server yet."),
  unavailable: msg("Exit Watch could not reach its records. Try again shortly."),
};

export type SaleState =
  /** The request is the selected sale; no quote yet. */
  | { kind: "ready" }
  /** The last quote was linked, or said why it was not. */
  | { kind: "quoted"; link: SaleLink }
  /** The server refused to link the selected sale. */
  | { kind: "refused"; code: LinkRefusal; available: string | null }
  /** The person changed the size or the token. */
  | { kind: "changed" }
  /** The person chose to swap without the link. */
  | { kind: "off" };

export function SaleContext({
  selection,
  state,
  onRestore,
  onUnlink,
  onRelink,
}: {
  selection: SaleSelection;
  state: SaleState;
  onRestore: () => void;
  onUnlink: () => void;
  onRelink: () => void;
}) {
  const t = useT();
  const token = watchLabel(selection);
  const size = formatTokenAmount(selection.amountDecimal, selection.decimals);
  const indicative = groupDigits(exactAmount(selection.indicative.outAmount, selection.outputDecimals));
  const shortfall =
    selection.shortfallBps === null
      ? null
      : isAboveReference(selection)
        ? t("+{value} bps against CoinGecko's price", { value: formatBps(selection.shortfallBps) })
        : t("{value} bps under CoinGecko's price", { value: formatBps(selection.shortfallBps) });

  return (
    <section aria-label={t("From Exit Watch")} className="flex flex-col gap-2 rounded-card border border-border-subtle bg-surface-raised p-3">
      <p className="type-label flex items-center gap-1.5 text-text-muted">
        <DoorOpen size={13} strokeWidth={1.5} aria-hidden />
        {t("From Exit Watch · {share} of your {token}", { share: sharesLabel(selection.percents), token })}
      </p>
      <p className="type-label text-text-secondary">
        {t("Your check estimated about {usdc} USDC for {size} {token}", { usdc: indicative, size, token })}
        {shortfall !== null && <> · {shortfall}</>}
      </p>
      <p className="type-label text-text-muted">
        {t("Jupiter indicative quote at {time}, with no wallet named. Context only.", { time: utcTime(selection.indicative.quotedAt) })}
      </p>
      {selection.reference.token !== null && (
        <p className="type-label text-text-muted">
          {t("CoinGecko's price read at {time}.", { time: utcTime(selection.reference.token.observedAt) })}{" "}
          <a href={COINGECKO_API_URL} target="_blank" rel="noopener noreferrer" className="text-text-secondary underline underline-offset-2 hover:text-text-primary">
            {t("Price data by CoinGecko")}
          </a>
          {" · "}
          <a href={COINGECKO_ATTRIBUTION_URL} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-text-secondary hover:underline">
            {t("Attribution guide")}
          </a>
        </p>
      )}

      {state.kind === "ready" && (
        <p className="type-label text-text-secondary">
          {t("Getting a quote reads your balance again and asks Jupiter for an order for your wallet. That order, not the estimate, is what you approve.")}
        </p>
      )}

      {state.kind === "quoted" && state.link.linked && (
        <div className="flex flex-col gap-1 border-t border-border-subtle pt-2">
          <p className="type-label flex items-center gap-1.5 text-text-primary">
            <Link2 size={13} strokeWidth={1.5} aria-hidden />
            {t("The order below is what you approve")}
          </p>
          <p className="type-label text-text-secondary">
            {t("Built for your wallet at {time}: about {out} USDC, at least {min} USDC.", {
              time: utcTime(state.link.quotedAt),
              out: groupDigits(exactAmount(state.link.outAmount, selection.outputDecimals)),
              min: state.link.minOutAmount === null ? "—" : groupDigits(exactAmount(state.link.minOutAmount, selection.outputDecimals)),
            })}
          </p>
          <p className="type-label text-text-muted">
            {state.link.feeBps === null
              ? t("Jupiter's fee is inside that estimate.")
              : t("Jupiter's fee, {bps} bps, is inside that estimate.", { bps: String(state.link.feeBps) })}{" "}
            {state.link.networkFees === null
              ? t("Network fees are paid in SOL by your wallet, on top.")
              : t("Network fees, about {sol} SOL, are paid by your wallet, on top.", { sol: lamportsAsSol(state.link.networkFees.totalLamports) ?? "—" })}
          </p>
          <p className="type-label text-text-muted">
            {t("Exit Watch keeps this order and its signature to check what you receive.")}
          </p>
        </div>
      )}

      {state.kind === "quoted" && !state.link.linked && (
        <p className="type-label flex items-start gap-1.5 border-t border-border-subtle pt-2 text-text-secondary">
          <Link2Off size={13} strokeWidth={1.5} aria-hidden className="mt-0.5 shrink-0" />
          {state.link.code === "unsupported_route"
            ? t("Sunrise quotes this token across its own routes, which Exit Watch cannot record. The swap works as usual.")
            : t("There is nothing to sign for this quote, so nothing was linked.")}
        </p>
      )}

      {state.kind === "refused" && (
        <div role="alert" className="flex flex-col gap-2 border-t border-border-subtle pt-2">
          <p className="type-label text-negative">{t(REFUSAL[state.code])}</p>
          {state.code === "balance_changed" && state.available !== null && (
            <p className="type-label text-text-secondary">
              {t("It can sell {available} {token} now. Run the check again for its sizes.", {
                available: formatTokenAmount(exactAmount(state.available, selection.decimals), selection.decimals),
                token,
              })}
            </p>
          )}
          <Button size="sm" variant="quiet" className="self-start" onClick={onUnlink}>
            {t("Swap without linking it to Exit Watch")}
          </Button>
        </div>
      )}

      {state.kind === "changed" && (
        <div className="flex flex-col gap-2 border-t border-border-subtle pt-2">
          <p className="type-label text-text-secondary">
            {t("This is no longer the size you checked, so it will not be linked to Exit Watch or get a receipt.")}
          </p>
          <Button size="sm" variant="quiet" className="self-start" onClick={onRestore}>
            {t("Use the checked size: {size} {token}", { size, token })}
          </Button>
        </div>
      )}

      {state.kind === "off" && (
        <div className="flex flex-col gap-2 border-t border-border-subtle pt-2">
          <p className="type-label text-text-secondary">{t("Not linked to Exit Watch. This is an ordinary swap.")}</p>
          <Button size="sm" variant="quiet" className="self-start" onClick={onRelink}>
            {t("Link it to the check again")}
          </Button>
        </div>
      )}
    </section>
  );
}
