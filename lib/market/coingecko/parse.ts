/* ---------------------------------------------------------------------------
   CoinGecko's answers, parsed. Pure, so the shapes are tested directly.

   Three reads feed Elyra's price of record (lib/providers/coingecko.ts):

     /coins/markets?ids=…                      a coin by CoinGecko id: price,
                                               24h change, range and volume,
                                               market cap, FDV, supply, and
                                               when CoinGecko last updated it
     /simple/token_price/{platform}            a token by contract address —
                                               CoinGecko's price aggregated
                                               across every venue it tracks
     /onchain/simple/networks/{n}/token_price  a token by address from its
                                               best DEX pool (GeckoTerminal)

   A row whose price is not a positive finite number is dropped, never read
   as zero: a missing price must stay missing all the way to the screen.
--------------------------------------------------------------------------- */

export interface CoinGeckoQuote {
  /** CoinGecko's coin id, e.g. "solana". */
  id: string;
  /** Upper-cased, as CoinGecko reports it — checked against the feed's ticker before use. */
  symbol: string;
  name: string;
  priceUsd: number;
  change24hPct: number | null;
  high24h: number | null;
  low24h: number | null;
  /** Summed across every venue CoinGecko tracks, in USD. */
  volume24hUsd: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  circulatingSupply: number | null;
  totalSupply: number | null;
  maxSupply: number | null;
  /** When CoinGecko last updated the price — its own timestamp, ISO 8601. */
  updatedAt: string;
}

/** A token priced by address. */
export interface TokenQuote {
  address: string;
  priceUsd: number;
  change24hPct: number | null;
  /**
   * When the price was observed: the provider's own timestamp where it gives
   * one (`observedBy: "provider"`), else when Elyra fetched it.
   */
  observedAt: string;
  observedBy: "provider" | "fetch";
  /** Which CoinGecko read priced it: the cross-venue aggregate, or the best on-chain pool. */
  basis: "aggregate" | "onchain";
}

function finite(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function positive(value: unknown): number | null {
  const n = finite(value);
  return n !== null && n > 0 ? n : null;
}

/** Seconds since the epoch (a number or a numeric string) to ISO, or null. */
function fromSeconds(value: unknown): string | null {
  const n = finite(value);
  return n === null || n <= 0 ? null : new Date(n * 1000).toISOString();
}

function isoOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const at = Date.parse(value);
  return Number.isFinite(at) ? new Date(at).toISOString() : null;
}

/** `/coins/markets` rows. A row without a usable price or update time is dropped. */
export function parseMarketQuotes(body: unknown): CoinGeckoQuote[] {
  if (!Array.isArray(body)) return [];
  const out: CoinGeckoQuote[] = [];
  for (const raw of body) {
    if (raw === null || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const price = positive(row.current_price);
    const updatedAt = isoOrNull(row.last_updated);
    if (typeof row.id !== "string" || typeof row.symbol !== "string" || price === null || updatedAt === null) continue;
    out.push({
      id: row.id,
      symbol: row.symbol.toUpperCase(),
      name: typeof row.name === "string" ? row.name : row.id,
      priceUsd: price,
      change24hPct: finite(row.price_change_percentage_24h),
      high24h: positive(row.high_24h),
      low24h: positive(row.low_24h),
      volume24hUsd: positive(row.total_volume),
      marketCapUsd: positive(row.market_cap),
      fdvUsd: positive(row.fully_diluted_valuation),
      circulatingSupply: positive(row.circulating_supply),
      totalSupply: positive(row.total_supply),
      maxSupply: positive(row.max_supply),
      updatedAt,
    });
  }
  return out;
}

/**
 * The address a response keyed it under, for an address that was asked.
 * Solana addresses are case-sensitive and answered as asked; an EVM address
 * comes back lower-cased.
 */
function keyFor(record: Record<string, unknown>, address: string): string | null {
  if (address in record) return address;
  const lower = address.toLowerCase();
  return Object.keys(record).find((key) => key.toLowerCase() === lower) ?? null;
}

/** `/simple/token_price/{platform}`, for the addresses asked. */
export function parseTokenPrices(body: unknown, asked: readonly string[], fetchedAt: string): Map<string, TokenQuote> {
  const out = new Map<string, TokenQuote>();
  if (body === null || typeof body !== "object" || Array.isArray(body)) return out;
  const record = body as Record<string, unknown>;
  for (const address of asked) {
    const key = keyFor(record, address);
    const row = key === null ? null : record[key];
    if (row === null || typeof row !== "object") continue;
    const fields = row as Record<string, unknown>;
    const price = positive(fields.usd);
    if (price === null) continue;
    const observed = fromSeconds(fields.last_updated_at);
    out.set(address, {
      address,
      priceUsd: price,
      change24hPct: finite(fields.usd_24h_change),
      observedAt: observed ?? fetchedAt,
      observedBy: observed === null ? "fetch" : "provider",
      basis: "aggregate",
    });
  }
  return out;
}

/** `/onchain/simple/networks/{network}/token_price/{addresses}`, for the addresses asked. */
export function parseOnchainTokenPrices(body: unknown, asked: readonly string[], fetchedAt: string): Map<string, TokenQuote> {
  const out = new Map<string, TokenQuote>();
  const attributes = (body as { data?: { attributes?: Record<string, unknown> } } | null)?.data?.attributes;
  const prices = attributes?.token_prices;
  if (prices === null || typeof prices !== "object") return out;
  const pick = (field: string): Record<string, unknown> => {
    const value = attributes?.[field];
    return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
  };
  const changes = pick("h24_price_change_percentage");
  const trades = pick("last_trade_timestamp");
  for (const address of asked) {
    const key = keyFor(prices as Record<string, unknown>, address);
    if (key === null) continue;
    const price = positive((prices as Record<string, unknown>)[key]);
    if (price === null) continue;
    /* The last trade in the pool that priced it is when the price was last true. */
    const observed = fromSeconds(trades[key]);
    out.set(address, {
      address,
      priceUsd: price,
      change24hPct: finite(changes[key]),
      observedAt: observed ?? fetchedAt,
      observedBy: observed === null ? "fetch" : "provider",
      basis: "onchain",
    });
  }
  return out;
}

/* ---------------------------------------------------------------------------
   On-chain data kept exact — for Exit Watch, whose arithmetic is exact

   The readers above turn a price into a number for display paths. These keep
   CoinGecko's decimal strings as sent, because Exit Watch multiplies them by
   token amounts and compares the result to a tolerance (lib/exitWatch/).
--------------------------------------------------------------------------- */

/** A plain decimal string, or null — never a number that has been through a float. */
function decimalText(value: unknown): string | null {
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : null;
  if (typeof value !== "string") return null;
  const text = value.trim();
  return /^[+-]?\d*\.?\d+(?:[eE][+-]?\d+)?$/.test(text) ? text : null;
}

function positiveText(value: unknown): string | null {
  const text = decimalText(value);
  return text !== null && Number(text) > 0 ? text : null;
}

/** One token's on-chain price and what CoinGecko reports beside it. */
export interface OnchainTokenData {
  address: string;
  /** USD per token, CoinGecko's own decimal string. */
  priceUsd: string;
  /** Summed reserves across the token's pools, USD. */
  reserveUsd: string | null;
  volume24hUsd: string | null;
  change24hPct: string | null;
  /** The last trade in the pool that priced it, when CoinGecko says; else the fetch time. */
  observedAt: string;
  observedBy: "provider" | "fetch";
}

/** `/onchain/simple/networks/{network}/token_price/{addresses}` with reserves and volume, exact. */
export function parseOnchainTokenData(body: unknown, asked: readonly string[], fetchedAt: string): Map<string, OnchainTokenData> {
  const out = new Map<string, OnchainTokenData>();
  const attributes = (body as { data?: { attributes?: Record<string, unknown> } } | null)?.data?.attributes;
  const prices = attributes?.token_prices;
  if (prices === null || typeof prices !== "object") return out;
  const pick = (field: string): Record<string, unknown> => {
    const value = attributes?.[field];
    return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
  };
  const reserves = pick("total_reserve_in_usd");
  const volumes = pick("h24_volume_usd");
  const changes = pick("h24_price_change_percentage");
  const trades = pick("last_trade_timestamp");
  for (const address of asked) {
    const key = keyFor(prices as Record<string, unknown>, address);
    if (key === null) continue;
    const price = positiveText((prices as Record<string, unknown>)[key]);
    if (price === null) continue;
    const observed = fromSeconds(trades[key]);
    out.set(address, {
      address,
      priceUsd: price,
      reserveUsd: decimalText(reserves[key]),
      volume24hUsd: decimalText(volumes[key]),
      change24hPct: decimalText(changes[key]),
      observedAt: observed ?? fetchedAt,
      observedBy: observed === null ? "fetch" : "provider",
    });
  }
  return out;
}

/** One pool, from `/onchain/networks/{network}/tokens/{address}/pools`. */
export interface OnchainPool {
  /** CoinGecko's id, "{network}_{address}". */
  id: string;
  address: string;
  name: string;
  dexId: string | null;
  dexName: string | null;
  baseTokenAddress: string | null;
  quoteTokenAddress: string | null;
  reserveUsd: string | null;
  volume24hUsd: string | null;
  transactions24h: { buys: number; sells: number; buyers: number | null; sellers: number | null } | null;
  /** The last hour's trades and volume, the freshest activity the pool list carries. */
  transactions1h: { buys: number; sells: number; buyers: number | null; sellers: number | null } | null;
  volume1hUsd: string | null;
  priceChange24hPct: string | null;
  createdAt: string | null;
}

/** "solana_EP2i…" → "EP2i…": a relationship id is the network and the address. */
function addressFromId(id: unknown, network: string): string | null {
  if (typeof id !== "string") return null;
  const prefix = `${network}_`;
  return id.startsWith(prefix) && id.length > prefix.length ? id.slice(prefix.length) : null;
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

/** The pools in the order CoinGecko ranked them. A pool without an address is dropped. */
export function parseTokenPools(body: unknown, network: string): OnchainPool[] {
  const record = body as { data?: unknown; included?: unknown } | null;
  if (record === null || typeof record !== "object" || !Array.isArray(record.data)) return [];
  const dexNames = new Map<string, string>();
  if (Array.isArray(record.included)) {
    for (const raw of record.included) {
      const entry = raw as { id?: unknown; type?: unknown; attributes?: { name?: unknown } } | null;
      if (entry?.type === "dex" && typeof entry.id === "string" && typeof entry.attributes?.name === "string") dexNames.set(entry.id, entry.attributes.name);
    }
  }

  const pools: OnchainPool[] = [];
  for (const raw of record.data) {
    const entry = raw as {
      id?: unknown;
      attributes?: Record<string, unknown>;
      relationships?: Record<string, { data?: { id?: unknown } | null } | undefined>;
    } | null;
    const attributes = entry?.attributes;
    if (entry === null || attributes === undefined || typeof entry.id !== "string") continue;
    const address = typeof attributes.address === "string" && attributes.address.length > 0 ? attributes.address : addressFromId(entry.id, network);
    if (address === null) continue;

    const dexId = entry.relationships?.dex?.data?.id;
    const volumes = attributes.volume_usd as Record<string, unknown> | undefined;
    const changes = attributes.price_change_percentage as Record<string, unknown> | undefined;
    const windows = attributes.transactions as Record<string, unknown> | undefined;
    const day = windows?.h24 as Record<string, unknown> | undefined;
    const buys = count(day?.buys);
    const sells = count(day?.sells);
    const hour = windows?.h1 as Record<string, unknown> | undefined;
    const hourBuys = count(hour?.buys);
    const hourSells = count(hour?.sells);

    pools.push({
      id: entry.id,
      address,
      name: typeof attributes.name === "string" ? attributes.name : address,
      dexId: typeof dexId === "string" ? dexId : null,
      dexName: typeof dexId === "string" ? (dexNames.get(dexId) ?? null) : null,
      baseTokenAddress: addressFromId(entry.relationships?.base_token?.data?.id, network),
      quoteTokenAddress: addressFromId(entry.relationships?.quote_token?.data?.id, network),
      reserveUsd: decimalText(attributes.reserve_in_usd),
      volume24hUsd: decimalText(volumes?.h24),
      transactions24h: buys === null || sells === null ? null : { buys, sells, buyers: count(day?.buyers), sellers: count(day?.sellers) },
      transactions1h: hourBuys === null || hourSells === null ? null : { buys: hourBuys, sells: hourSells, buyers: count(hour?.buyers), sellers: count(hour?.sellers) },
      volume1hUsd: decimalText(volumes?.h1),
      priceChange24hPct: decimalText(changes?.h24),
      createdAt: isoOrNull(attributes.pool_created_at),
    });
  }
  return pools;
}

/* ---------------------------------------------------------------------------
   Liquidity events by pool — /onchain/networks/{network}/pools/{pool}/liquidity_events

   CoinGecko records adds and removes for a few DEXes only (on Solana,
   PumpSwap and Meteora DAMM v2), from May 2026 on, on its Analyst plan and
   above. Amounts are always positive; `kind` carries the direction. An
   event is kept only when every field that identifies it is present and
   well formed — a transaction hash, a block time, a direction and both
   amounts — so what is shown is what CoinGecko recorded, never a guess.
--------------------------------------------------------------------------- */

export interface LiquidityEvent {
  id: string;
  kind: "add" | "remove";
  /** The block's time, as CoinGecko reports it. */
  at: string;
  blockNumber: number | null;
  /** The Solana transaction signature. */
  txHash: string;
  fromAddress: string | null;
  baseTokenAddress: string | null;
  /** Always positive, in whole tokens, exactly as sent. */
  baseTokenAmount: string;
  quoteTokenAddress: string | null;
  quoteTokenAmount: string;
  baseTokenPriceUsd: string | null;
  quoteTokenPriceUsd: string | null;
  /** Both tokens together, USD, at the event's own prices. */
  volumeUsd: string | null;
}

/** A Solana transaction signature: base58, 64 bytes. */
const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;

function amountText(value: unknown): string | null {
  const text = decimalText(value);
  return text !== null && !text.startsWith("-") ? text : null;
}

/** The events on one page, newest first as CoinGecko sends them, and its cursor for the next. */
export function parseLiquidityEvents(body: unknown, network: string): { events: LiquidityEvent[]; nextCursor: string | null } {
  const record = body as { data?: unknown; meta?: { next_cursor?: unknown } } | null;
  if (record === null || typeof record !== "object" || !Array.isArray(record.data)) return { events: [], nextCursor: null };
  const events: LiquidityEvent[] = [];
  for (const raw of record.data) {
    const entry = raw as { id?: unknown; attributes?: Record<string, unknown> } | null;
    const a = entry?.attributes;
    if (entry === null || a === undefined || typeof entry.id !== "string") continue;
    const kind = a.kind === "add" || a.kind === "remove" ? a.kind : null;
    const at = isoOrNull(a.block_timestamp);
    const txHash = typeof a.tx_hash === "string" && SIGNATURE.test(a.tx_hash) ? a.tx_hash : null;
    const baseAmount = amountText(a.base_token_amount);
    const quoteAmount = amountText(a.quote_token_amount);
    if (kind === null || at === null || txHash === null || baseAmount === null || quoteAmount === null) continue;
    const address = (value: unknown) => (typeof value === "string" && value.length > 0 ? (addressFromId(value, network) ?? value) : null);
    events.push({
      id: entry.id,
      kind,
      at,
      blockNumber: typeof a.block_number === "number" && Number.isSafeInteger(a.block_number) ? a.block_number : null,
      txHash,
      fromAddress: typeof a.tx_from_address === "string" && a.tx_from_address.length > 0 ? a.tx_from_address : null,
      baseTokenAddress: address(a.base_token_address),
      baseTokenAmount: baseAmount,
      quoteTokenAddress: address(a.quote_token_address),
      quoteTokenAmount: quoteAmount,
      baseTokenPriceUsd: amountText(a.base_token_price_in_usd),
      quoteTokenPriceUsd: amountText(a.quote_token_price_in_usd),
      volumeUsd: amountText(a.volume_in_usd),
    });
  }
  const cursor = record.meta?.next_cursor;
  return { events, nextCursor: typeof cursor === "string" && cursor.length > 0 ? cursor : null };
}
