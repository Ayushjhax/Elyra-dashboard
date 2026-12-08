"use client";

import { InfoTip } from "@/components/shell/RouteDrawer";
import { SourceLine } from "@/components/exitWatch/parts";
import { formatTokenAmount, toNumber } from "@/lib/exitWatch/present";
import type { ExitCheck, ShareReference as ShareFacts } from "@/lib/exitWatch/types";
import { formatPriceUsd, formatTimestamp, formatUsd } from "@/lib/format";
import { useT } from "@/lib/i18n/client";
import type { Translator } from "@/lib/i18n/translate";

/* ---------------------------------------------------------------------------
   The share behind a tokenized share's exit check (lib/exitWatch/shares.ts).

   Context, set apart from the check: how many shares one token stands for,
   read from the mint, and the share's own price with its source, time and
   market session. The exit above is judged against CoinGecko's on-chain
   price of the token, and nothing here changes a figure in it.
--------------------------------------------------------------------------- */

const MASK = "▒▒▒▒▒▒";

function issuerName(issuer: ShareFacts["issuer"], t: Translator): string {
  return issuer === "backed" ? t("Backed's xStocks") : t("Ondo Global Markets");
}

/** Pyth names a session when the market is not in its regular one; Yahoo's stand-in says "closed". */
function sessionName(session: string | null, t: Translator): string {
  switch (session?.toLowerCase() ?? null) {
    case "regular":
      return t("regular session");
    case "premarket":
      return t("pre-market");
    case "postmarket":
      return t("after hours");
    case "overnight":
      return t("overnight");
    case "closed":
      return t("market closed, last close");
    case null:
      return t("session not reported");
    default:
      return t("outside regular hours");
  }
}

export function ShareReference({ check, now, masked }: { check: ExitCheck; now: number | null; masked: boolean }) {
  const t = useT();
  const facts = check.shares;
  if (facts === undefined) return null;
  const { ticker } = facts;
  const shares = toNumber(facts.shares);
  const price = toNumber(facts.share?.priceUsd ?? null);
  const value = toNumber(facts.share?.positionUsd ?? null);

  return (
    <section className="flex flex-col gap-3 rounded-card border border-border-subtle bg-surface-raised p-3" aria-labelledby="share-reference-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h3 id="share-reference-title" className="type-body-sm flex items-center gap-1 font-medium text-text-primary">
          {t("The share behind it")}
          <InfoTip
            text={t(
              "This token stands for {ticker} shares. Its exit is judged against CoinGecko's on-chain price of the token: what its own market on Solana pays. The share's price is a separate reference, never the benchmark.",
              { ticker },
            )}
          />
        </h3>
        <span className="type-label text-text-muted">{issuerName(facts.issuer, t)}</span>
      </div>

      <dl className="grid grid-cols-1 gap-3 @[22rem]:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="type-label flex items-center gap-1 text-text-muted">
            {t("Shares per token")}
            <InfoTip
              text={t(
                "The mint's Token-2022 multiplier. The issuer raises it as dividends are reinvested, and wallets that apply it show the stored amount times it. Quotes and CoinGecko's price are per stored token, so the exit above needs no adjustment.",
              )}
            />
          </dt>
          <dd className="type-data-sm text-text-primary">{facts.multiplier ?? "—"}</dd>
          {facts.readAt !== null ? (
            <SourceLine name={facts.sources.multiplier.name} href={facts.sources.multiplier.url} detail={t("the mint's multiplier")} at={facts.readAt} now={now} />
          ) : (
            <span className="type-label text-text-muted">{t("The mint couldn't be read just now.")}</span>
          )}
          {facts.next !== null && (
            <span className="type-label text-text-muted">
              {t("Set to change to {multiplier} from {date}.", { multiplier: facts.next.multiplier, date: formatTimestamp(facts.next.from, t.locale) })}
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="type-label text-text-muted">{t("This position")}</dt>
          <dd className="type-data-sm text-text-primary">
            {shares === null ? "—" : t("{amount} {ticker} shares", { amount: masked ? MASK : formatTokenAmount(facts.shares as string, 4), ticker })}
          </dd>
        </div>

        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="type-label text-text-muted">{t("{ticker} share", { ticker })}</dt>
          <dd className="type-data-sm text-text-primary">{price === null ? "—" : formatPriceUsd(price)}</dd>
          {facts.share !== null && facts.sources.share !== null ? (
            <SourceLine name={facts.sources.share.name} href={facts.sources.share.url} detail={sessionName(facts.share.session, t)} at={facts.share.publishedAt} now={now} />
          ) : (
            <span className="type-label text-text-muted">
              {facts.shareError?.code === "unconfigured" ? t("Share prices aren't set up on this server.") : t("The share's price couldn't be read just now.")}
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="type-label text-text-muted">{t("At the share price")}</dt>
          <dd className="type-data-sm text-text-primary">{value === null ? "—" : masked ? MASK : formatUsd(value)}</dd>
          <span className="type-label text-text-muted">{t("A separate reference, not the benchmark.")}</span>
        </div>
      </dl>

      <p className="type-label text-text-muted">
        {t("A tokenized share is a token issued against the share, not the share itself. Its issuer does not offer it to US persons.")}
      </p>
    </section>
  );
}
