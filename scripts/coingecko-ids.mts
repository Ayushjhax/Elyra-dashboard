/* ---------------------------------------------------------------------------
   Regenerates lib/market/coingecko/ids.ts: which CoinGecko coin each of
   Pyth's crypto feeds is.

     pnpm market:coingecko-ids

   Both lists are public and need no key: Pyth's symbol list (the catalogue
   Elyra's assets come from) and CoinGecko's top coins by market cap. A feed
   is matched only when the two agree on both the ticker and the name, so a
   ticker two coins share is never guessed at:

     - its ticker must name exactly the CoinGecko coins with that symbol in
       CoinGecko's top `DEPTH` (case-insensitive);
     - of those, exactly one may agree with Pyth's name ("SOLANA / US DOLLAR"
       → "solana"), compared on the coin's CoinGecko name and its id — or,
       when several do, exactly one may match it outright ("DAI" is Dai, not
       "DAI on PulseChain");
     - a coin whose name changed since Pyth named the feed (XRP is "ripple",
       POL was MATIC) is matched only from `REVIEWED`, each read by a person.

   Everything else is printed and left out, and Elyra prices it from Pyth.
   The runtime checks again: lib/market/prices.ts drops a CoinGecko row whose
   symbol is not the feed's ticker.
--------------------------------------------------------------------------- */

import { writeFileSync } from "node:fs";

const PYTH_SYMBOLS = "https://pyth.dourolabs.app/v1/symbols";
const COINGECKO_MARKETS = "https://api.coingecko.com/api/v3/coins/markets";
/** How deep into CoinGecko's ranking a ticker is checked for a second coin that shares it. */
const DEPTH_PAGES = 4;
const OUT = new URL("../lib/market/coingecko/ids.ts", import.meta.url);

/**
 * Feeds whose CoinGecko name and id share no word with Pyth's description,
 * each checked by hand against both listings. Keyed by Pyth ticker.
 */
const REVIEWED: Record<string, { id: string; why: string }> = {
  USD1: { id: "usd1-wlfi", why: "World Liberty Financial's USD1" },
  VVV: { id: "venice-token", why: "Venice AI's token" },
  EURCV: { id: "societe-generale-forge-eurcv", why: "Société Générale Forge's EUR CoinVertible (Pyth spells it SOGIETE)" },
  STRCX: { id: "strategy-pp-variable-xstock", why: "Backed's Strategy variable-rate preferred xStock" },
  SPCXX: { id: "spacex-xstocks", why: "Backed's SpaceX xStock" },
  USDSUI: { id: "usdsui", why: "the Sui Dollar" },
  GOOGLON: { id: "alphabet-class-a-ondo-tokenized-stock", why: "Ondo's tokenized Alphabet Class A" },
  XSGD: { id: "xsgd", why: "StraitsX's Singapore dollar" },
};

interface PythRow {
  symbol: string | null;
  description: string | null;
  asset_type: string | null;
  state: string | null;
}

interface CoinRow {
  id: string;
  symbol: string;
  name: string;
  market_cap_rank: number | null;
}

async function json<T>(url: string): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(url, { headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; Elyra/1.0)" } });
    /* The keyless API answers 429 past its per-address limit; it resets within a minute. */
    if (response.status === 429 && attempt < 3) {
      await new Promise((resolve) => setTimeout(resolve, 30_000));
      continue;
    }
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return (await response.json()) as T;
  }
}

const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/** "SOLANA / US DOLLAR" and "Solana" agree; so do "POLYGON ECOSYSTEM TOKEN" and "polygon-ecosystem-token". */
function agree(a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  if (x.length < 3 || y.length < 3) return x === y;
  return x === y || x.includes(y) || y.includes(x);
}

const pyth = await json<PythRow[]>(PYTH_SYMBOLS);
const coins: CoinRow[] = [];
for (let page = 1; page <= DEPTH_PAGES; page += 1) {
  coins.push(...(await json<CoinRow[]>(`${COINGECKO_MARKETS}?vs_currency=usd&order=market_cap_desc&per_page=250&page=${page}`)));
  /* The keyless API is rate-limited per address. */
  await new Promise((resolve) => setTimeout(resolve, 2_500));
}

const bySymbol = new Map<string, CoinRow[]>();
for (const coin of coins) {
  const key = coin.symbol.toUpperCase();
  bySymbol.set(key, [...(bySymbol.get(key) ?? []), coin]);
}

const rank = new Map(coins.map((coin, index) => [coin.id, index]));
const matched: Array<{ pythSymbol: string; id: string; how: string }> = [];
const skipped: string[] = [];
for (const feed of pyth) {
  if (feed.asset_type !== "crypto" || feed.state !== "stable" || feed.symbol === null) continue;
  const ticker = /^Crypto\.([A-Z0-9]+)\/USD$/.exec(feed.symbol)?.[1];
  if (ticker === undefined) continue;
  const candidates = bySymbol.get(ticker) ?? [];
  if (candidates.length === 0) continue;
  const name = (feed.description ?? "").split(" / ")[0].trim();
  const agreeing = candidates.filter((coin) => agree(coin.name, name) || agree(coin.id, name));
  const exact = agreeing.filter((coin) => norm(coin.name) === norm(name) || norm(coin.id) === norm(name));
  const reviewed = REVIEWED[ticker];
  if (agreeing.length === 1) {
    matched.push({ pythSymbol: feed.symbol, id: agreeing[0].id, how: "name" });
  } else if (agreeing.length > 1 && exact.length === 1) {
    matched.push({ pythSymbol: feed.symbol, id: exact[0].id, how: "name" });
  } else if (agreeing.length === 0 && reviewed !== undefined && candidates.some((coin) => coin.id === reviewed.id)) {
    matched.push({ pythSymbol: feed.symbol, id: reviewed.id, how: `reviewed: ${reviewed.why}` });
  } else {
    skipped.push(`${feed.symbol} "${name}" ↔ ${candidates.map((coin) => `${coin.id} "${coin.name}"`).join(", ")}`);
  }
}

/* By CoinGecko's market-cap rank, so the first page the price layer asks for
   (250 coins, one request) holds the coins most often on screen. */
matched.sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
const lines = matched.map(({ pythSymbol, id, how }) => `  ${JSON.stringify(pythSymbol)}: ${JSON.stringify(id)},${how === "name" ? "" : ` // ${how}`}`);

writeFileSync(
  OUT,
  `/* ---------------------------------------------------------------------------
   Which CoinGecko coin each Pyth crypto feed is. GENERATED by
   scripts/coingecko-ids.mts on ${new Date().toISOString().slice(0, 10)} — edit that script, never this file.

   A feed is here only when Pyth's ticker and name agree with exactly one
   coin in CoinGecko's top ${DEPTH_PAGES * 250} (or a person reviewed the match), so a ticker
   two coins share is left out rather than guessed. A feed that is not here
   is priced from Pyth. ${matched.length} feeds; ${skipped.length} candidates were left out.
   Ordered by CoinGecko's market-cap rank: lib/providers/coingecko.ts asks
   for them a page of 250 at a time, and only for the pages a read needs.

   Pure data: shared by the server price layer and its tests.
--------------------------------------------------------------------------- */

/** Pyth symbol → CoinGecko coin id. */
export const COINGECKO_IDS: Readonly<Record<string, string>> = {
${lines.join("\n")}
};
`,
);

console.log(`Wrote ${matched.length} matches to ${OUT.pathname}.`);
if (skipped.length > 0) console.log(`Left out (ticker matched, name did not, or two coins agreed):\n  ${skipped.join("\n  ")}`);
