"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Clock, ExternalLink, Loader2, ReceiptText, RefreshCw } from "lucide-react";
import { COINGECKO_API_URL, COINGECKO_ATTRIBUTION_URL, GECKOTERMINAL_URL, JUPITER_URL } from "@/components/exitWatch/parts";
import { useBalancesHidden } from "@/components/portfolio/primitives";
import { useElyraAuth } from "@/components/providers/PrivyClientProvider";
import { Button } from "@/components/ui/Button";
import { formatSignedBps, formatSignedUnits, groupDigits, formatTokenAmount, sharesLabel, shortMint, USDC_MINT, WSOL_MINT } from "@/lib/exitWatch/present";
import type { ReceiptCode, ReceiptStatus, SaleReceipt, TokenMovement } from "@/lib/exitWatch/receipt";
import { exactAmount } from "@/lib/exitWatch/sale";
import { utcTime } from "@/lib/exitWatch/watch";
import { useT } from "@/lib/i18n/client";
import { msg } from "@/lib/i18n/translate";
import { fromBaseUnits } from "@/lib/solana/amount";
import { txExplorerUrl } from "@/lib/solana/address";
import { useAuthedFetch } from "@/lib/useAuthedFetch";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   An Exit Watch sale's execution receipt.

   Three figures in one unit, USDC, for the same input amount: CoinGecko's
   benchmark when the order was reviewed, the final executable quote, and
   the net USDC that arrived on-chain — each with its source and time — and
   the gaps between them. The SOL the transaction cost is shown on its own,
   never taken from the USDC. The exit check's earlier indicative quote is
   kept apart, labelled as context. Every figure comes from the server's
   receipt (lib/exitWatch/receipt.ts); nothing here computes one.

   A pending receipt is looked at again a few times, then left to "Check
   again" (and the five-minute tick, which settles it too).
--------------------------------------------------------------------------- */

const MASK = "▒▒▒▒▒▒";
const POLL_MS = 6_000;
const POLL_TRIES = 10;

const STATUS: Record<ReceiptStatus, string> = {
  pending: msg("Pending"),
  verified: msg("Verified on-chain"),
  failed: msg("Failed"),
  rejected: msg("Rejected"),
  unsupported: msg("Unsupported"),
};

/** The words for a receipt's code, given the token and the sizes involved. */
function reasonText(receipt: SaleReceipt, token: string, t: ReturnType<typeof useT>): string | null {
  const code: ReceiptCode | null = receipt.code;
  if (receipt.status === "pending" && code === null) return t("Not checked yet.");
  switch (code) {
    case null:
      return null;
    case "not_seen":
      return t("Not on-chain yet. Solana usually shows a swap within seconds; Exit Watch checks again.");
    case "seen":
      return t("The network has this transaction, but its details aren't readable yet. Exit Watch checks again.");
    case "unavailable":
      return t("The Solana network couldn't be reached to check this sale. Try again shortly.");
    case "unconfigured":
      return t("This server has no Solana connection configured, so it can't check sales.");
    case "onchain_error":
      return t("This transaction landed and failed, so nothing was sold. The network fee was still paid.");
    case "not_landed":
      return t("This transaction never landed: it is past the time it could be included, and the network has no record of it. Nothing was sold and no fee was paid.");
    case "other_transaction":
      return t("The transaction under this sale's signature isn't the order Exit Watch recorded, so it isn't counted as this sale.");
    case "other_signer":
      return t("That transaction wasn't signed and paid for by the wallet the order was built for.");
    case "wrong_input":
      return t("That transaction didn't take {token} from your wallet.", { token });
    case "size_mismatch":
      return t("That transaction took a different amount of {token} than the order was for, so its USDC can't be compared with the order's.", { token });
    case "no_usdc_credit":
      return t("That transaction paid no USDC to your wallet.");
    case "extra_movements":
      return t("This sale also moved other tokens in your wallet, so Exit Watch can't state it as a plain sale. What moved is listed below.");
    case "sol_unaccounted":
      return t("Your SOL fell by more than the sale, the fee and account deposits explain, and the transaction's own transfers don't account for the rest, so Exit Watch doesn't state a verified figure.");
    case "no_record":
      return t("The network returned this transaction without its execution record, so its outcome can't be read.");
  }
}

function tokenOf(receipt: SaleReceipt): string {
  if (receipt.token.native) return "SOL";
  return receipt.token.verified && receipt.token.symbol !== null ? receipt.token.symbol : shortMint(receipt.token.mint);
}

/** Signed lamports as SOL, exact: "-0.00203928", "0.001". */
function solText(lamports: string): string {
  const negative = lamports.startsWith("-");
  const digits = negative ? lamports.slice(1) : lamports;
  if (!/^\d+$/.test(digits)) return lamports;
  return `${negative ? "−" : ""}${fromBaseUnits(BigInt(digits), 9)}`;
}

function movementLabel(movement: TokenMovement, receipt: SaleReceipt): string {
  if (movement.mint === USDC_MINT) return "USDC";
  if (movement.mint === WSOL_MINT) return "wSOL";
  if (movement.mint === receipt.token.mint) return tokenOf(receipt);
  return shortMint(movement.mint);
}

function StatusChip({ status }: { status: ReceiptStatus }) {
  const t = useT();
  const Icon = status === "verified" ? CircleCheck : status === "pending" ? Clock : CircleAlert;
  return (
    <span
      className={cn(
        "type-label inline-flex items-center gap-1 rounded-full border px-2 py-0.5",
        status === "verified" && "border-positive/40 bg-positive-bg text-positive",
        status === "pending" && "border-border-subtle text-text-secondary",
        status === "failed" && "border-negative/40 bg-negative-bg text-negative",
        (status === "rejected" || status === "unsupported") && "border-caution/40 bg-caution-bg text-caution",
      )}
    >
      <Icon size={12} strokeWidth={2} aria-hidden />
      {t(STATUS[status])}
    </span>
  );
}

function Figure({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <dt className="type-label text-text-secondary">{label}</dt>
        <dd className="type-data-sm text-text-primary tabular-nums">{value}</dd>
      </div>
      {children !== undefined && <p className="type-label text-text-muted">{children}</p>}
    </div>
  );
}

function Link({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-text-secondary hover:underline">
      {children}
    </a>
  );
}

export function ReceiptCard({
  receipt,
  masked,
  checking = false,
  onCheck,
}: {
  receipt: SaleReceipt;
  masked: boolean;
  checking?: boolean;
  onCheck?: () => void;
}) {
  const t = useT();
  const token = tokenOf(receipt);
  const { figures } = receipt;
  const hide = (text: string) => (masked ? MASK : text);
  const usdc = (text: string) => hide(`${groupDigits(text)} USDC`);
  const size = hide(formatTokenAmount(figures.input.amountDecimal, figures.input.decimals));
  const reason = reasonText(receipt, token, t);
  const benchmark = figures.benchmark;

  return (
    <article className="flex flex-col gap-3 rounded-card border border-border-subtle bg-surface-raised p-3" aria-label={t("Execution receipt")}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <h4 className="type-label flex items-center gap-1.5 text-text-secondary">
            <ReceiptText size={13} strokeWidth={1.5} aria-hidden />
            {t("Execution receipt")}
          </h4>
          <p className="type-data-sm text-text-primary tabular-nums">
            {t("Sold {size} {token} · {share} of your {token}", { size, token, share: sharesLabel(receipt.percents) })}
          </p>
          {receipt.submittedAt !== null && <p className="type-label text-text-muted">{t("Sent {time}", { time: utcTime(receipt.submittedAt) })}</p>}
        </div>
        <StatusChip status={receipt.status} />
      </header>

      {reason !== null && (
        <p role={receipt.status === "pending" ? "status" : undefined} className={cn("type-label", receipt.status === "pending" ? "text-text-secondary" : "text-text-primary")}>
          {reason}
        </p>
      )}

      <section aria-label={t("Three figures in USDC")}>
        <p className="type-label text-text-muted">{t("For the same {size} {token}, in USDC:", { size, token })}</p>
        <dl className="flex flex-col divide-y divide-border-subtle">
          <Figure label={t("CoinGecko benchmark at review")} value={benchmark.usdc === null ? "—" : usdc(benchmark.usdc)}>
            {benchmark.usdc === null ? (
              benchmark.reason === "not_read" ? (
                t("No CoinGecko price was read when this order was reviewed.")
              ) : (
                t("CoinGecko had no usable price for this token or for USDC when this order was reviewed.")
              )
            ) : (
              <>
                {t("{token} at ${token_usd} ÷ USDC at ${usdc_usd}", { token, token_usd: benchmark.tokenPriceUsd, usdc_usd: benchmark.usdcPriceUsd })}
                {" · "}
                <Link href={benchmark.basis === "onchain" ? GECKOTERMINAL_URL : COINGECKO_API_URL}>CoinGecko</Link>{" "}
                {benchmark.basis === "aggregate" ? t("aggregated price") : t("on-chain price")}
                {" · "}
                {t("observed {time}", { time: utcTime(benchmark.observedAt) })}
                {benchmark.stale && <> · {t("stale")}</>}
              </>
            )}
          </Figure>
          <Figure label={t("Final executable quote")} value={usdc(figures.quote.usdc)}>
            <Link href={JUPITER_URL}>Jupiter</Link>
            {" · "}
            {t("order built for your wallet {time}", { time: utcTime(figures.quote.quotedAt) })}
            {figures.quote.minUsdc !== null && <> · {t("at least {min} USDC", { min: hide(groupDigits(figures.quote.minUsdc)) })}</>}
            {figures.quote.feeBps !== null && <> · {t("Jupiter's fee, {bps} bps, is inside it", { bps: String(figures.quote.feeBps) })}</>}
          </Figure>
          <Figure label={t("Net USDC received on-chain")} value={figures.fill === null ? "—" : usdc(figures.fill.usdc)}>
            {figures.fill === null ? (
              t("Only a verified receipt states what arrived.")
            ) : (
              <>
                {t("Solana RPC")}
                {" · "}
                {t("your wallet's USDC balance change")}
                {" · "}
                {t("slot {slot}", { slot: groupDigits(String(figures.fill.slot)) })}
                {figures.fill.at !== null && <> · {utcTime(figures.fill.at)}</>}
              </>
            )}
          </Figure>
        </dl>
      </section>

      {(figures.benchmarkToQuote !== null || figures.quoteToFill !== null) && (
        <section aria-label={t("Differences")}>
          <p className="type-label text-text-muted">{t("Differences, for the same {size} {token}:", { size, token })}</p>
          <dl className="flex flex-col divide-y divide-border-subtle">
            {figures.benchmarkToQuote !== null && (
              <Figure
                label={t("Benchmark → quote")}
                value={masked ? MASK : `${formatSignedUnits(figures.benchmarkToQuote.usdc, 6)} USDC · ${formatSignedBps(figures.benchmarkToQuote.bps)} bps`}
              >
                {t("The route, price impact and Jupiter's fee, as quoted.")}
              </Figure>
            )}
            {figures.quoteToFill !== null && (
              <Figure label={t("Quote → fill")} value={masked ? MASK : `${formatSignedUnits(figures.quoteToFill.usdc, 6)} USDC · ${formatSignedBps(figures.quoteToFill.bps)} bps`}>
                {t("What changed between the quote and execution.")}
              </Figure>
            )}
          </dl>
        </section>
      )}

      {receipt.network !== null && (
        <section aria-label={t("Paid in SOL")}>
          <p className="type-label text-text-muted">{t("Paid in SOL from your wallet, separately — never taken from the USDC above:")}</p>
          <dl className="flex flex-col divide-y divide-border-subtle">
            <Figure label={t("Network fee")} value={`${solText(receipt.network.feeLamports)} SOL`}>
              {t("From the transaction's on-chain record.")}
            </Figure>
            {receipt.network.rentLamports !== null && receipt.network.rentLamports !== "0" && (
              <Figure label={t("Token account deposits")} value={`${solText(receipt.network.rentLamports)} SOL`}>
                {t("Rent held by token accounts; it comes back when an account is closed.")}
              </Figure>
            )}
            {receipt.network.otherSolLamports !== null && receipt.network.otherSolLamports !== "0" && (
              <Figure label={t("Other SOL paid")} value={`${solText(receipt.network.otherSolLamports)} SOL`}>
                {t("Sent by this transaction beyond the fee and deposits, such as a tip.")}
              </Figure>
            )}
          </dl>
        </section>
      )}

      {receipt.movements.length > 0 && receipt.status !== "verified" && (
        <section aria-label={t("What moved in your wallet")}>
          <p className="type-label text-text-muted">{t("What moved in your wallet:")}</p>
          <ul className="flex flex-col">
            {receipt.movements.map((movement) => (
              <li key={movement.mint} className="type-data-sm flex justify-between gap-3 tabular-nums">
                <span className="text-text-secondary">{movementLabel(movement, receipt)}</span>
                <span className="text-text-primary">{masked ? MASK : formatSignedUnits(exactSigned(movement.delta, movement.decimals), movement.decimals)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {receipt.indicative !== null && (
        <section aria-label={t("Earlier check, indicative")} className="rounded-card border border-border-subtle px-3 py-2">
          <p className="type-label text-text-secondary">{t("Earlier check, indicative")}</p>
          <p className="type-label text-text-muted">
            {t("Exit Watch's check at {time} estimated {usdc} for this size. Jupiter answered with no wallet named: context, not one of the figures above.", {
              time: utcTime(receipt.indicative.checkedAt),
              usdc: usdc(exactAmount(receipt.indicative.outAmount, receipt.outputDecimals)),
            })}
          </p>
        </section>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          {receipt.signature !== "" && (
            <a
              href={txExplorerUrl(receipt.signature)}
              target="_blank"
              rel="noopener noreferrer"
              className="type-label inline-flex items-center gap-1.5 text-text-secondary hover:text-text-primary"
            >
              <ExternalLink size={12} aria-hidden />
              {t("View on Solana Explorer")}
            </a>
          )}
          <span className="type-label text-text-muted">
            <Link href={COINGECKO_API_URL}>{t("Price data by CoinGecko")}</Link>
            {" · "}
            <Link href={COINGECKO_ATTRIBUTION_URL}>{t("Attribution guide")}</Link>
          </span>
        </div>
        {receipt.status === "pending" && onCheck !== undefined && (
          <Button size="sm" variant="quiet" disabled={checking} onClick={onCheck}>
            {checking ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <RefreshCw size={14} strokeWidth={1.5} aria-hidden />}
            {t("Check again")}
          </Button>
        )}
      </footer>
      {receipt.checkedAt !== null && <p className="type-label text-text-muted">{t("Checked {time}", { time: utcTime(receipt.checkedAt) })}</p>}
    </article>
  );
}

/** Signed base units as an exact signed decimal. */
function exactSigned(delta: string, decimals: number): string {
  const negative = delta.startsWith("-");
  const digits = negative ? delta.slice(1) : delta;
  return `${negative ? "-" : ""}${exactAmount(digits, decimals)}`;
}

/* ---------------------------------------------------------------------------
   Checking one sale
--------------------------------------------------------------------------- */

type Problem = { code: string; error: string };

/** One sale's receipt, asked for now and again while it is pending. */
export function useSaleReceipt(orderId: string | null, signature: string | null) {
  const send = useAuthedFetch();
  const [receipt, setReceipt] = useState<SaleReceipt | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [checking, setChecking] = useState(false);
  const tries = useRef(0);

  const check = useCallback(async () => {
    if (orderId === null) return;
    setChecking(true);
    try {
      const response = await send("/api/exit-watch/receipts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(signature === null ? { orderId } : { orderId, signature }),
      });
      const body = (await response.json().catch(() => ({}))) as { receipt?: SaleReceipt; error?: string; code?: string };
      if (response.ok && body.receipt !== undefined) {
        setReceipt(body.receipt);
        setProblem(null);
      } else {
        setProblem({ code: body.code ?? "unavailable", error: body.error ?? "" });
      }
    } catch {
      setProblem({ code: "network", error: "" });
    } finally {
      setChecking(false);
    }
  }, [orderId, signature, send]);

  useEffect(() => {
    tries.current = 0;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a read on open: the request is the external system this syncs with
    void check();
  }, [check]);

  /* Pending: look again a few times, then leave it to "Check again". */
  useEffect(() => {
    if (receipt === null || receipt.status !== "pending" || tries.current >= POLL_TRIES) return;
    const timer = setTimeout(() => {
      tries.current += 1;
      void check();
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [receipt, check]);

  return { receipt, problem, checking, check };
}

function problemText(problem: Problem, t: ReturnType<typeof useT>): string {
  switch (problem.code) {
    case "unconfigured":
      return t("Receipts aren't set up on this server yet.");
    case "rate_limited":
      return t("Too many checks at once. Try again in a minute.");
    case "unauthorized":
      return t("Sign in to see your receipts.");
    case "unrelated_signature":
      return t("That signature is not the one Exit Watch recorded for this sale, so it was not checked.");
    case "order_not_found":
    case "not_submitted":
      return t("This sale has no transaction to check.");
    default:
      return t("This receipt couldn't be checked just now. Try again shortly.");
  }
}

/** A just-sent sale's receipt, checked as it settles. */
export function LiveReceipt({ orderId, signature, masked }: { orderId: string; signature: string; masked: boolean }) {
  const t = useT();
  const { receipt, problem, checking, check } = useSaleReceipt(orderId, signature);
  if (receipt === null) {
    return (
      <div className="flex flex-col gap-2 rounded-card border border-border-subtle bg-surface-raised p-3" aria-live="polite">
        <p className="type-label flex items-center gap-1.5 text-text-secondary">
          {problem === null ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <CircleAlert size={13} aria-hidden />}
          {problem === null ? t("Checking the transaction on-chain…") : problemText(problem, t)}
        </p>
        {problem !== null && (
          <Button size="sm" variant="quiet" className="self-start" disabled={checking} onClick={() => void check()}>
            <RefreshCw size={14} strokeWidth={1.5} aria-hidden />
            {t("Check again")}
          </Button>
        )}
      </div>
    );
  }
  return (
    <div aria-live="polite">
      <ReceiptCard receipt={receipt} masked={masked} checking={checking} onCheck={() => void check()} />
      {problem !== null && <p className="type-label mt-1 text-negative">{problemText(problem, t)}</p>}
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Every sale: the Receipts tab
--------------------------------------------------------------------------- */

function ListedReceipt({ initial, masked }: { initial: SaleReceipt; masked: boolean }) {
  /* A settled receipt is shown as stored; anything else is checked now. */
  const settled = initial.settled;
  const live = useSaleReceipt(settled ? null : initial.orderId, null);
  const receipt = live.receipt ?? initial;
  return <ReceiptCard receipt={receipt} masked={masked} checking={live.checking} onCheck={settled ? undefined : () => void live.check()} />;
}

export function SalesReceipts() {
  const t = useT();
  const auth = useElyraAuth();
  const send = useAuthedFetch();
  const hidden = useBalancesHidden();
  const [state, setState] = useState<{ status: "loading" } | { status: "ready"; receipts: SaleReceipt[] } | { status: "failed"; problem: Problem }>({ status: "loading" });

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const response = await send("/api/exit-watch/receipts");
      const body = (await response.json().catch(() => ({}))) as { receipts?: SaleReceipt[]; error?: string; code?: string };
      if (response.ok && Array.isArray(body.receipts)) setState({ status: "ready", receipts: body.receipts });
      else setState({ status: "failed", problem: { code: body.code ?? "unavailable", error: body.error ?? "" } });
    } catch {
      setState({ status: "failed", problem: { code: "network", error: "" } });
    }
  }, [send]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a read on open: the request is the external system this syncs with
    if (auth.authenticated) void load();
  }, [auth.authenticated, load]);

  if (!auth.authenticated) {
    return <p className="type-body-sm rounded-card border border-border-subtle bg-surface-raised p-3 text-text-secondary">{t("Sign in to see the receipts of sales you made from Exit Watch.")}</p>;
  }
  if (state.status === "loading") {
    return (
      <p className="type-label flex items-center gap-1.5 text-text-secondary">
        <Loader2 size={13} className="animate-spin" aria-hidden />
        {t("Loading your receipts…")}
      </p>
    );
  }
  if (state.status === "failed") {
    return (
      <div className="flex flex-col gap-2 rounded-card border border-border-subtle bg-surface-raised p-3">
        <p className="type-body-sm text-text-secondary">{problemText(state.problem, t)}</p>
        <Button size="sm" variant="quiet" className="self-start" onClick={() => void load()}>
          <RefreshCw size={14} strokeWidth={1.5} aria-hidden />
          {t("Try again")}
        </Button>
      </div>
    );
  }
  if (state.receipts.length === 0) {
    return (
      <p className="type-body-sm rounded-card border border-border-subtle bg-surface-raised p-3 text-text-secondary">
        {t("No sales yet. When you sell a size from an exit check, its receipt appears here: what CoinGecko's price implied, what Jupiter's order said, and what arrived on-chain.")}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="type-label text-text-muted">{t("Sales you made from Exit Watch, newest first. Each is checked against the order you approved and the chain's own record.")}</p>
      {state.receipts.map((receipt) => (
        <ListedReceipt key={receipt.orderId} initial={receipt} masked={hidden} />
      ))}
    </div>
  );
}
