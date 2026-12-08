import { Fragment } from "react";
import { COINGECKO_URL, sourceNames } from "@/lib/market/priceSource";
import type { PriceSource } from "@/lib/market/pyth/types";

/**
 * The sources behind a set of prices, by name — CoinGecko first and linked,
 * as its attribution asks wherever its data is shown. Names are brand names
 * and stay untranslated.
 */
export function PriceSources({ rows }: { rows: Iterable<{ source?: PriceSource }> }) {
  const names = sourceNames(rows);
  return (
    <>
      {names.map((name, index) => (
        <Fragment key={name}>
          {index > 0 && " · "}
          {name === "CoinGecko" ? (
            <a href={COINGECKO_URL} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-text-secondary hover:underline">
              {name}
            </a>
          ) : (
            name
          )}
        </Fragment>
      ))}
    </>
  );
}
