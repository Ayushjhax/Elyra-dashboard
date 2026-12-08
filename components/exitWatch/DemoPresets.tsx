"use client";

import { ChevronRight } from "lucide-react";
import { Tip } from "@/components/shell/RouteDrawer";
import { CoinMark } from "@/components/ui/CoinMark";
import { CompanyMark } from "@/components/ui/CompanyMark";
import { EXIT_SAMPLES, type ExitSample } from "@/lib/exitWatch/samples";
import { formatTokenAmount } from "@/lib/exitWatch/present";
import { useTickerLogos } from "@/lib/market/tickerLogos";
import { useT } from "@/lib/i18n/client";

/* ---------------------------------------------------------------------------
   The demo: verified tokens at fixed, labelled sample sizes, runnable
   without signing in — long-tail crypto and a tokenized Nasdaq share. Choosing one opens its check; it runs when the person
   presses "Run exit check", since every run spends live quotes.
--------------------------------------------------------------------------- */

const SYMBOLS = EXIT_SAMPLES.map((sample) => sample.symbol);

export function DemoPresets({ onPick }: { onPick: (sample: ExitSample) => void }) {
  const t = useT();
  const logos = useTickerLogos(SYMBOLS);
  return (
    <div className="flex flex-col gap-3">
      <p className="type-body-sm text-text-secondary">
        {t("See what leaving a position would cost, without signing in. Each sample is a fixed, illustrative quantity of a verified token; the prices and quotes are live.")}
      </p>
      <ul className="flex flex-col gap-1.5">
        {EXIT_SAMPLES.map((sample) => (
          <li key={sample.id} className="relative flex min-w-0 items-center gap-3 rounded-card border border-border-subtle bg-surface-raised p-3 transition-colors duration-[var(--dur-fast)] ease-brand hover:border-border-strong hover:bg-surface-hover">
            <button type="button" onClick={() => onPick(sample)} className="absolute inset-0 rounded-card" aria-label={t("Open the {symbol} sample", { symbol: sample.symbol })} />
            {sample.share !== undefined ? (
              <CompanyMark ticker={sample.share.ticker} size={28} />
            ) : (
              <CoinMark symbol={sample.symbol} logo={logos(sample.symbol).logo} fallbackLogo={logos(sample.symbol).fallbackLogo} size={28} />
            )}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="type-body-sm font-medium text-text-primary">{sample.symbol}</span>
              <span className="type-label truncate text-text-muted">{sample.name}</span>
              {sample.share !== undefined && (
                <span className="type-label truncate text-text-secondary">
                  {t("A tokenized {ticker} share, listed on {exchange}", { ticker: sample.share.ticker, exchange: sample.share.exchange })}
                </span>
              )}
            </span>
            <span className="relative z-10 flex shrink-0 flex-col items-end gap-0.5">
              <span className="type-data-sm text-text-primary">{t("{amount} {unit}", { amount: formatTokenAmount(sample.quantity, 6), unit: sample.symbol })}</span>
              <Tip openOnTap label={t("An illustrative quantity, not anyone's holding. The prices and quotes behind it are live.")}>
                <span tabIndex={0} className="type-label rounded-chip border border-accent-quiet px-1.5 text-text-primary">
                  {t("Sample size")}
                </span>
              </Tip>
            </span>
            <ChevronRight size={14} strokeWidth={1.5} aria-hidden className="shrink-0 text-text-muted" />
          </li>
        ))}
      </ul>
      <p className="type-label text-text-muted">{t("The samples are fixed so this page can't be used to quote any token at any size.")}</p>
    </div>
  );
}
