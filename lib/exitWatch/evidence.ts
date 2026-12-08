import type { PoolRef } from "@/lib/exitWatch/types";

/* ---------------------------------------------------------------------------
   Pool evidence: which pools get liquidity events, and how a reading is
   worded. Pure, and client-safe.

   CoinGecko records liquidity adds and removes only for some DEXes — on
   Solana, PumpSwap and Meteora DAMM v2 (docs: Liquidity Events by Pool
   Address) — and answers 400 for any other pool. So events are asked for
   only for top pools on those DEXes, by GeckoTerminal's DEX id, and only
   the highest-ranked few: each is a request, and a token's top pools can
   be many pools on one DEX.

   Words matter here. A fall in a pool's reported USD reserves is an
   observation — prices move reserves as much as withdrawals do — and is
   never called a withdrawal. Only a recorded `remove` event, with its
   amounts, time and transaction, is described as liquidity withdrawn.
--------------------------------------------------------------------------- */

/** GeckoTerminal's ids for the Solana DEXes CoinGecko records liquidity events for. */
export const LIQUIDITY_EVENT_DEXES: readonly string[] = ["pumpswap", "meteora-damm-v2"];

/** How many top pools have their events read, in CoinGecko's rank order. */
export const EVENT_POOL_LIMIT = 3;

/** Whether CoinGecko records liquidity events for this pool's DEX. */
export function recordsLiquidityEvents(pool: Pick<PoolRef, "dex">): boolean {
  return pool.dex !== null && LIQUIDITY_EVENT_DEXES.includes(pool.dex.id);
}

/** The top pools whose events are read: on a recorded DEX, highest-ranked first, at most EVENT_POOL_LIMIT. */
export function eventPools<T extends Pick<PoolRef, "dex">>(pools: readonly T[]): T[] {
  return pools.filter(recordsLiquidityEvents).slice(0, EVENT_POOL_LIMIT);
}
