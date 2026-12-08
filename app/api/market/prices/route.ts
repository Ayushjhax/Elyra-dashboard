import { NextResponse, type NextRequest } from "next/server";
import { dayStatsForAssets, type DayStats } from "@/lib/market/pyth/change";
import { assetsByIds, pythConfigured } from "@/lib/market/pyth/catalog";
import { pricesWithStats } from "@/lib/market/prices";
import { PythError, type PriceRow } from "@/lib/market/pyth/types";
import { CoinGeckoError } from "@/lib/providers/coingecko";

/* ---------------------------------------------------------------------------
   Live prices for a set of feeds.

   GET /api/market/prices?ids=6,1,2

   The price is Elyra's price of record (lib/market/prices.ts): CoinGecko's
   for the coins it prices, else Pyth's, else a stand-in — each row names its
   source and the source's own update time. Where CoinGecko priced a row, the
   24h change, range and volume are CoinGecko's too; elsewhere they come from
   the exchanges (crypto) or Yahoo (the rest) — see lib/market/pyth/change.ts
   — and `statsSource` says which. A feed with no change figure reports null
   rather than a number this app cannot stand behind.

   CoinGecko's answer is cached for its own refresh period and Pyth's for ten
   seconds, server-side, so a room full of dashboards polling this route costs
   about one upstream request per refresh.
--------------------------------------------------------------------------- */

const MAX_IDS = 200;

/** Matches the server-side price TTL: re-asking sooner cannot return anything new. */
const CACHE_HEADER = "public, max-age=5, stale-while-revalidate=30";

export async function GET(request: NextRequest) {
  if (!pythConfigured()) {
    return NextResponse.json(
      {
        error: "unconfigured",
        message: "PYTH_API_KEY is not set, so the asset catalogue cannot be read and no live prices are available.",
        prices: [],
      },
      { status: 503 },
    );
  }

  const raw = request.nextUrl.searchParams.get("ids") ?? "";
  const ids: number[] = [];
  for (const part of raw.split(",")) {
    const id = Number.parseInt(part.trim(), 10);
    if (Number.isInteger(id) && id > 0) ids.push(id);
    if (ids.length >= MAX_IDS) break;
  }

  if (ids.length === 0) {
    return NextResponse.json({ prices: [], fetchedAt: new Date().toISOString() });
  }

  try {
    const assets = await assetsByIds(ids);

    /* The change lookup is a different upstream and must not gate the price:
       settled separately so an exchange outage costs one column, not the row.
       Rows CoinGecko priced carry its 24h window, so only the rest are asked. */
    const record = await pricesWithStats(ids);
    const elsewhere = assets.filter((asset) => !record.stats.has(asset.id));
    const changes = await dayStatsForAssets(elsewhere).catch(() => new Map<number, DayStats>());

    const rows: PriceRow[] = record.prices.map((price) => {
      const coingecko = record.stats.get(price.id);
      const other = changes.get(price.id);
      return {
        id: price.id,
        symbol: price.symbol,
        price: price.price,
        source: price.source ?? "pyth",
        change24hPct: coingecko?.change24hPct ?? other?.change24hPct ?? null,
        high24h: coingecko !== undefined ? coingecko.high24h : (other?.high24h ?? null),
        low24h: coingecko !== undefined ? coingecko.low24h : (other?.low24h ?? null),
        volume24h: coingecko !== undefined ? coingecko.volume24h : (other?.volume24h ?? null),
        statsSource: coingecko !== undefined ? "coingecko" : (other?.source ?? null),
        confidence: price.confidence,
        emaPrice: price.emaPrice,
        publisherCount: price.publisherCount,
        marketSession: price.marketSession,
        publishedAt: price.publishedAt,
      };
    });

    return NextResponse.json(
      {
        prices: rows,
        fetchedAt: new Date().toISOString(),
        /* Named so the client can show which feeds went missing rather than
           silently rendering a shorter list. */
        unavailable: ids.filter((id) => !rows.some((row) => row.id === id)),
      },
      { headers: { "cache-control": CACHE_HEADER } },
    );
  } catch (error: unknown) {
    if (error instanceof CoinGeckoError) {
      return NextResponse.json({ error: "upstream", message: error.message, prices: [] }, { status: 503 });
    }
    if (error instanceof PythError) {
      const status = error.kind === "unauthorized" ? 502 : 503;
      return NextResponse.json(
        { error: error.kind, message: error.message, prices: [] },
        { status },
      );
    }
    console.error("[market/prices]", error);
    return NextResponse.json(
      { error: "internal", message: "Price lookup failed.", prices: [] },
      { status: 500 },
    );
  }
}
