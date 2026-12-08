import "server-only";

import { fromBase, parseDec, toDecimalString, type Dec } from "@/lib/exitWatch/decimal";
import {
  checkStatus,
  chooseReading,
  evaluate,
  exitSizes,
  isStaleObservation,
  solExitAmount,
  type QuoteOutcome,
  type ReferenceInput,
} from "@/lib/exitWatch/engine";
import type { ExitSample } from "@/lib/exitWatch/samples";
import { pickScanned, pricingOrder, rankRows, referenceValue, SCAN_LIMIT, SCAN_PRICE_LIMIT, scanCandidates, scanState, type Described, type RawHolding } from "@/lib/exitWatch/scan";
import { eventPools } from "@/lib/exitWatch/evidence";
import type {
  ExitCheck,
  ExitPools,
  ExitPosition,
  ExitReference,
  ExitScan,
  ExitStep,
  LiquidityEventRef,
  PoolEvents,
  PoolRef,
  PriceRead,
  ReferenceStatus,
  ScanRow,
  ShareReference,
  SourceRef,
} from "@/lib/exitWatch/types";
import { benchmarkFor, multiplierAt, scaledUiAmountOf, times, tokenizedShareOf } from "@/lib/exitWatch/shares";
import type { LiquidityEvent, OnchainPool, OnchainTokenData, TokenQuote } from "@/lib/market/coingecko/parse";
import { pythConfigured, usEquityAssets } from "@/lib/market/pyth/catalog";
import { pricesForIds } from "@/lib/market/prices";
import type { MintAccountFacts } from "@/lib/passport/derive";
import { readMint } from "@/lib/passport/server";
import {
  CoinGeckoError,
  coingeckoAggregateTokenData,
  coingeckoLiquidityEvents,
  coingeckoOnchainSource,
  coingeckoOnchainTokenData,
  coingeckoTokenPools,
} from "@/lib/providers/coingecko";
import { paced, quoteSlots } from "@/lib/exitWatch/pace";
import { jupiterIndicativeQuote, type IndicativeQuote, type IndicativeQuoteRequest } from "@/lib/providers/jupiter";
import type { ToolResult } from "@/lib/providers/types";
import { accountExplorerUrl, txExplorerUrl } from "@/lib/solana/address";
import { toBaseUnits } from "@/lib/solana/amount";
import { readHolding, readSolHolding, readTokenHoldings, type Holding } from "@/lib/solana/holdings";
import { resolveTokens } from "@/lib/solana/tokens";
import { assetByMint } from "@/lib/trade";

/* ---------------------------------------------------------------------------
   One exit check, end to end — the reads behind lib/exitWatch/engine.ts.

     amount     the signed-in wallet's own balance, read from the chain on the
                server (lib/solana/holdings.ts), or a sample's fixed quantity
     decimals   from the chain: the node's token account, or the mint account
     reference  CoinGecko's aggregated price by contract address and its
                on-chain price (with reserves and 24h volume), each read for
                the token and USDC in one request; one chosen per token
                (chooseReading in the engine)
     pools      CoinGecko's top pools for the token, and the recorded liquidity
                events of the highest-ranked few on a DEX CoinGecko records
                them for (lib/exitWatch/evidence.ts)
     quotes     Jupiter's quote-only order for each size, into canonical USDC

   The three reads run at once, and each fails alone: a CoinGecko outage
   leaves the quotes standing, a rate-limited size leaves the other sizes
   standing. Quotes are asked two at a time, so one check never bursts past
   Jupiter's per-second limit, and none is cached.
--------------------------------------------------------------------------- */

/** Circle's USDC on Solana — the only output Exit Watch quotes into. */
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
/** Native SOL is quoted, priced and swapped as wrapped SOL's mint. */
export const WSOL_MINT = "So11111111111111111111111111111111111111112";

/** Quotes in flight at once, for any one check, scan or round trip. */
export const QUOTE_CONCURRENCY = 2;
const POOL_LIMIT = 10;
const NETWORK = "solana";

/* ---------------------------------------------------------------------------
   Decimals, from the chain
--------------------------------------------------------------------------- */

/** A mint's decimals never change, so each is read from the chain once per process. */
const decimalsByMint = new Map<string, number>([[WSOL_MINT, 9]]);

export async function mintDecimals(mint: string, read: (mint: string) => Promise<{ decimals: number }> = readMint): Promise<number> {
  const known = decimalsByMint.get(mint);
  if (known !== undefined) return known;
  const { decimals } = await read(mint);
  decimalsByMint.set(mint, decimals);
  return decimals;
}

/* ---------------------------------------------------------------------------
   Positions
--------------------------------------------------------------------------- */

export type PositionError = { code: "not_held" | "already_usdc"; message: string };

/** The share behind a tokenized share on Elyra's list, spread into a description; nothing for any other token. */
export function shareTickerOf(mint: string): { shareTicker?: string } {
  const share = tokenizedShareOf(assetByMint(mint));
  return share === null ? {} : { shareTicker: share.ticker };
}

/** How a token is named: from Elyra's list, then Jupiter's verified index, else by its address alone. */
export async function describeToken(mint: string): Promise<Described> {
  const listed = assetByMint(mint);
  if (listed !== null) return { symbol: listed.symbol, name: listed.name, verified: true, ...shareTickerOf(mint) };
  const indexed = (await resolveTokens([mint], { priced: false }).catch(() => new Map())).get(mint);
  if (indexed !== undefined) return { symbol: indexed.symbol, name: indexed.name, verified: true };
  /* Unverified: a claimed symbol is not repeated as if it were a name. */
  return { symbol: null, name: null, verified: false };
}

/**
 * The signed-in wallet's position in `mint` ("SOL" for native SOL), sized to
 * what one swap from this wallet can spend.
 */
export async function holdingPosition(
  owner: string,
  mint: string,
  deps: { read: (owner: string, mint: string) => Promise<Holding | null>; describe: typeof describeToken } = { read: readHolding, describe: describeToken },
): Promise<ExitPosition | PositionError> {
  if (mint === USDC_MINT) return { code: "already_usdc", message: "This position is already USDC, the currency Exit Watch quotes into." };
  const native = mint === "SOL" || mint === WSOL_MINT;
  const holding = await deps.read(owner, native ? "SOL" : mint);
  const balanceReadAt = new Date().toISOString();
  if (holding === null || BigInt(holding.amount) <= BigInt(0)) return { code: "not_held", message: "This wallet holds none of that token." };

  if (native) {
    const lamports = BigInt(holding.amount);
    const amount = solExitAmount(lamports);
    return {
      kind: "holding",
      sampleId: null,
      mint: WSOL_MINT,
      native: true,
      symbol: "SOL",
      name: "Solana",
      verified: true,
      decimals: 9,
      amount: amount.toString(),
      amountDecimal: toDecimalString(fromBase(amount, 9)),
      heldAmount: lamports.toString(),
      reservedAmount: (lamports - amount).toString(),
      illustrative: false,
      balanceReadAt,
    };
  }

  /* A swap spends from the associated token account; anything in an
     auxiliary account is held, shown, and not sized. */
  const sendable = BigInt(holding.sendable);
  const named = await deps.describe(mint);
  return {
    kind: "holding",
    sampleId: null,
    mint,
    native: false,
    ...named,
    decimals: holding.decimals,
    amount: sendable.toString(),
    amountDecimal: toDecimalString(fromBase(sendable, holding.decimals)),
    heldAmount: holding.amount !== holding.sendable ? holding.amount : null,
    reservedAmount: null,
    illustrative: false,
    balanceReadAt,
  };
}

/** A public sample at its illustrative quantity, its decimals read from the mint account. */
export async function samplePosition(sample: ExitSample, decimalsOf: (mint: string) => Promise<number> = mintDecimals): Promise<ExitPosition> {
  const decimals = await decimalsOf(sample.mint);
  const amount = toBaseUnits(sample.quantity, decimals);
  if (amount === null) throw new Error(`Sample ${sample.id} has a quantity that is not a positive amount.`);
  return {
    kind: "sample",
    sampleId: sample.id,
    mint: sample.mint,
    native: false,
    symbol: sample.symbol,
    name: sample.name,
    verified: true,
    ...shareTickerOf(sample.mint),
    decimals,
    amount,
    amountDecimal: toDecimalString(fromBase(BigInt(amount), decimals)),
    heldAmount: null,
    reservedAmount: null,
    illustrative: true,
    balanceReadAt: null,
  };
}

/* ---------------------------------------------------------------------------
   The check
--------------------------------------------------------------------------- */

export interface CheckDeps {
  aggregate: (platform: "solana", addresses: readonly string[]) => Promise<{ tokens: Map<string, TokenQuote>; fetchedAt: string }>;
  tokenData: (network: "solana", addresses: readonly string[]) => Promise<{ tokens: Map<string, OnchainTokenData>; fetchedAt: string }>;
  pools: (network: "solana", address: string) => Promise<{ pools: OnchainPool[]; fetchedAt: string }>;
  liquidityEvents: (network: "solana", pool: string) => Promise<{ events: LiquidityEvent[]; more: boolean; fetchedAt: string }>;
  quote: (request: IndicativeQuoteRequest) => Promise<ToolResult<IndicativeQuote>>;
  source: typeof coingeckoOnchainSource;
  now: () => number;
  /** A tokenized share's mint account and its share's price. Absent, no share reference is read. */
  shares?: ShareDeps;
}

export interface ShareDeps {
  mint: (mint: string) => Promise<Pick<MintAccountFacts, "extensions">>;
  /** The share's price by ticker, or why there is none. */
  sharePrice: (ticker: string) => Promise<SharePriceRead>;
}

export type SharePriceRead =
  | { ok: true; feed: string; priceUsd: string; source: "pyth" | "yahoo"; publishedAt: string; session: string | null }
  | { ok: false; code: "unconfigured" | "no_feed" | "no_price" | "upstream"; message: string };

export const liveDeps: CheckDeps = {
  aggregate: coingeckoAggregateTokenData,
  tokenData: coingeckoOnchainTokenData,
  pools: coingeckoTokenPools,
  liquidityEvents: coingeckoLiquidityEvents,
  /* Paced to Jupiter's window, which the rest of Elyra shares (lib/exitWatch/pace.ts). */
  quote: paced(jupiterIndicativeQuote, quoteSlots),
  source: coingeckoOnchainSource,
  now: () => Date.now(),
  shares: { mint: readMint, sharePrice: readSharePrice },
};

/**
 * One US share's price: Pyth's US equity feed by its exact name, through the
 * price of record (lib/market/prices.ts), which hands a feed Pyth's plan
 * refuses to its Yahoo stand-in. CoinGecko prices tokens, not the shares
 * behind them, so the share's price comes from here and is labelled so.
 */
export async function readSharePrice(ticker: string): Promise<SharePriceRead> {
  if (!pythConfigured()) return { ok: false, code: "unconfigured", message: "Share prices are not configured on this server." };
  try {
    const asset = (await usEquityAssets([ticker])).get(ticker.toUpperCase());
    if (asset === undefined) return { ok: false, code: "no_feed", message: "No US equity feed is listed for this share." };
    const row = (await pricesForIds([asset.id]))[0];
    const price = row === undefined || !Number.isFinite(row.price) || row.price <= 0 ? null : parseDec(String(row.price));
    const source = row?.source === undefined || row.source === "pyth" ? "pyth" : row.source === "yahoo" ? "yahoo" : null;
    if (row === undefined || price === null || source === null) return { ok: false, code: "no_price", message: "The share's feed has no price just now." };
    return { ok: true, feed: asset.pythSymbol, priceUsd: toDecimalString(price), source, publishedAt: row.publishedAt, session: row.marketSession };
  } catch {
    return { ok: false, code: "upstream", message: "The share's price could not be read just now." };
  }
}

/** Whether a mint is a tokenized share on Elyra's verified list. */
function isTokenizedShare(mint: string): boolean {
  return tokenizedShareOf(assetByMint(mint)) !== null;
}

/**
 * The share behind a tokenized share's position: shares per token from the
 * mint (read fresh — the issuer moves the multiplier), and the share's own
 * price. Each part fails alone; null for any other token.
 */
export async function readShareReference(position: ExitPosition, deps: ShareDeps, now: () => number): Promise<ShareReference | null> {
  const share = tokenizedShareOf(assetByMint(position.mint));
  if (share === null) return null;
  const [mint, price] = await Promise.allSettled([deps.mint(position.mint), deps.sharePrice(share.ticker)]);
  const readAt = new Date(now()).toISOString();

  const basis = mint.status === "fulfilled" ? multiplierAt(scaledUiAmountOf(mint.value.extensions), now()) : null;
  const shares = basis === null ? null : times(position.amountDecimal, basis.multiplier);
  const priced = price.status === "fulfilled" ? price.value : ({ ok: false, code: "upstream", message: "The share's price could not be read just now." } as const);

  return {
    issuer: share.issuer,
    ticker: share.ticker,
    multiplier: basis?.multiplier ?? null,
    scaled: basis?.scaled ?? false,
    next: basis?.next ?? null,
    shares,
    readAt: basis === null ? null : readAt,
    mintError: basis === null ? { code: "mint_unreadable", message: "The mint could not be read just now, so the shares per token are not shown." } : null,
    share: priced.ok
      ? {
          priceUsd: priced.priceUsd,
          source: priced.source,
          feed: priced.feed,
          publishedAt: priced.publishedAt,
          session: priced.session,
          positionUsd: shares === null ? null : times(shares, priced.priceUsd),
        }
      : null,
    shareError: priced.ok ? null : { code: priced.code, message: priced.message },
    sources: {
      multiplier: {
        provider: "solana",
        name: "Solana RPC",
        url: "https://solana.com/docs/tokens/extensions/scaled-ui-amount",
        detail: "The mint account's Token-2022 scaled UI amount multiplier",
      },
      share: priced.ok
        ? priced.source === "yahoo"
          ? { provider: "yahoo", name: "Yahoo Finance", url: "https://finance.yahoo.com", detail: `Yahoo Finance's quote, standing in for Pyth's ${priced.feed}` }
          : { provider: "pyth", name: "Pyth", url: "https://www.pyth.network", detail: `Pyth's ${priced.feed} feed` }
        : null,
    },
  };
}

/** Runs `work` over `items`, at most `limit` at a time, keeping their order. */
export async function bounded<T, R>(items: readonly T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await work(items[index] as T);
    }
  });
  await Promise.all(lanes);
  return results;
}

/**
 * A failed CoinGecko read, in Exit Watch's words. CoinGecko's own messages
 * are written for the price feeds, where Pyth stands in; nothing stands in
 * for the benchmark here, so they would mislead.
 */
function failureOf(error: unknown): { code: string; message: string } {
  if (!(error instanceof CoinGeckoError)) return { code: "upstream", message: "CoinGecko could not be reached." };
  switch (error.kind) {
    case "rate_limit":
      return { code: "rate_limit", message: "CoinGecko's rate limit was reached. Its data is unavailable for about a minute." };
    case "refused":
      return { code: "refused", message: "CoinGecko's plan on this server does not include this on-chain data." };
    case "resting":
      return { code: "resting", message: "CoinGecko is paused after a rate limit or refusal. Its data is unavailable for now." };
    default:
      return { code: "upstream", message: "CoinGecko could not be reached." };
  }
}

function onchainRead(data: OnchainTokenData, now: number): PriceRead {
  return {
    basis: "onchain",
    mint: data.address,
    priceUsd: data.priceUsd,
    observedAt: data.observedAt,
    observedBy: data.observedBy,
    stale: isStaleObservation(data.observedAt, now),
    reserveUsd: data.reserveUsd,
    volume24hUsd: data.volume24hUsd,
    change24hPct: data.change24hPct,
  };
}

/** CoinGecko's aggregate arrives as a JSON number; it is carried on as the decimal string that number spells. */
function aggregateRead(quote: TokenQuote, now: number): PriceRead | null {
  const price = parseDec(String(quote.priceUsd));
  if (price === null) return null;
  return {
    basis: "aggregate",
    mint: quote.address,
    priceUsd: toDecimalString(price),
    observedAt: quote.observedAt,
    observedBy: quote.observedBy,
    stale: isStaleObservation(quote.observedAt, now),
    reserveUsd: null,
    volume24hUsd: null,
    change24hPct: quote.change24hPct === null ? null : String(quote.change24hPct),
  };
}

/** Every CoinGecko read for a set of mints and USDC, and the price chosen for each. */
interface ReferenceBatch {
  chosen: Map<string, PriceRead | null>;
  usdc: PriceRead | null;
  reads: PriceRead[];
  failures: ExitReference["failures"];
  fetchedAt: string | null;
  /** Set only when every read failed. */
  error: { code: string; message: string } | null;
}

/**
 * The benchmark for `mints` and for USDC: CoinGecko's aggregate and its
 * on-chain price, each read for every address at once (one request each, or
 * one per address for the aggregate without a key), and one chosen per token
 * by `chooseReading`. Either read may fail alone.
 */
async function readReferences(mints: readonly string[], deps: CheckDeps, aggregateMints: readonly string[] = mints): Promise<ReferenceBatch> {
  const asked = [...new Set([...mints, USDC_MINT])];
  const aggregateAsked = [...new Set([...aggregateMints, USDC_MINT])];
  const [aggregate, onchain] = await Promise.allSettled([deps.aggregate(NETWORK, aggregateAsked), deps.tokenData(NETWORK, asked)]);
  const now = deps.now();

  const reads: PriceRead[] = [];
  const failures: ExitReference["failures"] = [];
  const fetched: string[] = [];
  if (aggregate.status === "fulfilled") {
    fetched.push(aggregate.value.fetchedAt);
    for (const address of aggregateAsked) {
      const quote = aggregate.value.tokens.get(address);
      const read = quote === undefined ? null : aggregateRead(quote, now);
      if (read !== null) reads.push(read);
    }
  } else failures.push({ basis: "aggregate", ...failureOf(aggregate.reason) });
  if (onchain.status === "fulfilled") {
    fetched.push(onchain.value.fetchedAt);
    for (const address of asked) {
      const data = onchain.value.tokens.get(address);
      if (data !== undefined) reads.push(onchainRead(data, now));
    }
  } else failures.push({ basis: "onchain", ...failureOf(onchain.reason) });

  const fetchedAt = fetched.sort().at(-1) ?? null;
  if (aggregate.status === "rejected" && onchain.status === "rejected") {
    const first = failures[0] as ExitReference["failures"][number];
    return { chosen: new Map(mints.map((mint) => [mint, null])), usdc: null, reads, failures: [], fetchedAt, error: { code: first.code, message: first.message } };
  }
  return {
    chosen: new Map(mints.map((mint) => [mint, chooseReading(reads.filter((read) => read.mint === mint), benchmarkFor(isTokenizedShare(mint)))])),
    usdc: chooseReading(reads.filter((read) => read.mint === USDC_MINT)),
    reads,
    failures,
    fetchedAt,
    error: null,
  };
}

/** One token's reference from a batch: its status and the exact prices the engine computes with. */
function referenceFor(batch: ReferenceBatch, mint: string): { status: ReferenceStatus; input: ReferenceInput } {
  if (batch.error !== null) return { status: "error", input: { status: "error", tokenUsd: null, usdcUsd: null } };
  const token = batch.chosen.get(mint) ?? null;
  const usdc = batch.usdc;
  const status: ReferenceStatus = token === null || usdc === null ? "missing" : token.stale || usdc.stale ? "stale" : "fresh";
  return {
    status,
    input: { status, tokenUsd: token === null ? null : parseDec(token.priceUsd), usdcUsd: usdc === null ? null : parseDec(usdc.priceUsd) },
  };
}

export async function readReference(mint: string, deps: CheckDeps): Promise<{ reference: ExitReference; input: ReferenceInput }> {
  const batch = await readReferences([mint], deps);
  const { status, input } = referenceFor(batch, mint);
  return {
    reference: {
      status,
      token: batch.chosen.get(mint) ?? null,
      usdc: batch.usdc,
      reads: batch.reads,
      failures: batch.failures,
      fetchedAt: batch.fetchedAt,
      url: `https://www.geckoterminal.com/${NETWORK}/tokens/${mint}`,
      error: batch.error,
    },
    input,
  };
}

function poolRef(pool: OnchainPool): PoolRef {
  return {
    id: pool.id,
    address: pool.address,
    name: pool.name,
    dex: pool.dexId === null ? null : { id: pool.dexId, name: pool.dexName },
    baseTokenAddress: pool.baseTokenAddress,
    quoteTokenAddress: pool.quoteTokenAddress,
    reserveUsd: pool.reserveUsd,
    volume24hUsd: pool.volume24hUsd,
    transactions24h: pool.transactions24h,
    transactions1h: pool.transactions1h,
    volume1hUsd: pool.volume1hUsd,
    priceChange24hPct: pool.priceChange24hPct,
    createdAt: pool.createdAt,
    url: `https://www.geckoterminal.com/${NETWORK}/pools/${pool.address}`,
    accountUrl: accountExplorerUrl(pool.address),
  };
}

function eventRef(event: LiquidityEvent): LiquidityEventRef {
  return {
    id: event.id,
    kind: event.kind,
    at: event.at,
    txHash: event.txHash,
    txUrl: txExplorerUrl(event.txHash),
    fromAddress: event.fromAddress,
    baseTokenAddress: event.baseTokenAddress,
    baseTokenAmount: event.baseTokenAmount,
    quoteTokenAddress: event.quoteTokenAddress,
    quoteTokenAmount: event.quoteTokenAmount,
    volumeUsd: event.volumeUsd,
  };
}

/** One pool's recorded liquidity events. Each pool fails alone, and a plan without events is said as such, not as an error. */
async function readEvents(pool: PoolRef, deps: CheckDeps): Promise<PoolEvents> {
  const base = { pool: pool.address, dexId: pool.dex?.id ?? "" };
  try {
    const { events, more, fetchedAt } = await deps.liquidityEvents(NETWORK, pool.address);
    return { ...base, status: events.length === 0 ? "empty" : "ok", events: events.map(eventRef), more, fetchedAt, error: null };
  } catch (error: unknown) {
    const none = { events: [], more: false, fetchedAt: null };
    if (error instanceof CoinGeckoError && error.kind === "plan") {
      return { ...base, ...none, status: "plan", error: { code: "plan", message: "Liquidity events need CoinGecko's Analyst plan or above; this server's key is not on one." } };
    }
    if (error instanceof CoinGeckoError && error.kind === "refused") return { ...base, ...none, status: "refused", error: failureOf(error) };
    if (error instanceof CoinGeckoError && error.status === 400) {
      return { ...base, ...none, status: "unsupported", error: { code: "unsupported", message: "CoinGecko does not record liquidity events for this pool." } };
    }
    return { ...base, ...none, status: "error", error: failureOf(error) };
  }
}

async function readPools(mint: string, deps: CheckDeps): Promise<ExitPools> {
  try {
    const { pools, fetchedAt } = await deps.pools(NETWORK, mint);
    const top = pools.slice(0, POOL_LIMIT).map(poolRef);
    /* Events only for the few top pools on a DEX CoinGecko records; the rest have none to ask for. */
    const events = await Promise.all(eventPools(top).map((pool) => readEvents(pool, deps)));
    return { status: top.length === 0 ? "empty" : "ok", pools: top, fetchedAt, error: null, events };
  } catch (error: unknown) {
    return { status: "error", pools: [], fetchedAt: null, error: failureOf(error), events: [] };
  }
}

export function outcomeOf(result: ToolResult<IndicativeQuote>): QuoteOutcome {
  if (result.ok && result.data !== undefined) {
    const quote = result.data;
    return {
      kind: "quoted",
      outAmount: BigInt(quote.outAmount),
      meta: {
        minOutAmount: quote.minOutAmount,
        router: quote.router,
        routeLabels: quote.routeLabels,
        feeBps: quote.feeBps,
        feeMint: quote.feeMint,
        priceImpactPct: quote.priceImpactPct,
        requestId: quote.requestId,
        networkFees: quote.networkFees,
        quotedAt: quote.quotedAt,
      },
    };
  }
  const code = result.error?.code ?? "UPSTREAM_UNAVAILABLE";
  const message = result.error?.message ?? "Jupiter did not answer.";
  if (code === "NOT_FOUND") return { kind: "no_output", message };
  if (code === "RATE_LIMIT") return { kind: "rate_limited", message };
  return { kind: "error", code: code.toLowerCase(), message };
}

/** Where the benchmark comes from — CoinGecko's attribution, as its guidelines ask. */
export function referenceSource(deps: Pick<CheckDeps, "source">, mint: string | null = null): SourceRef {
  const onchainFirst = mint !== null && isTokenizedShare(mint);
  return {
    provider: "coingecko",
    name: "CoinGecko API",
    url: "https://www.coingecko.com/en/api",
    detail: onchainFirst
      ? `Powered by CoinGecko API: the token's on-chain price (${deps.source().name}), else the aggregated price by ${NETWORK} contract address`
      : `Powered by CoinGecko API: the aggregated price by ${NETWORK} contract address, else the on-chain price (${deps.source().name})`,
  };
}

/** Prices, pools and quotes for one position, evaluated against `tolerance` basis points. */
export async function runExitCheck(
  position: ExitPosition,
  tolerance: Dec,
  outputDecimals: number,
  deps: CheckDeps = liveDeps,
): Promise<ExitCheck> {
  const sizes = exitSizes(BigInt(position.amount));
  const asked = sizes.filter((size) => size.amount > BigInt(0));

  const [reference, pools, results, shares] = await Promise.all([
    readReference(position.mint, deps),
    readPools(position.mint, deps),
    bounded(asked, QUOTE_CONCURRENCY, (size) => deps.quote({ inputMint: position.mint, outputMint: USDC_MINT, amount: size.amount.toString() })),
    deps.shares === undefined ? Promise.resolve(null) : readShareReference(position, deps.shares, deps.now).catch(() => null),
  ]);

  const outcomes = new Map<string, QuoteOutcome>(asked.map((size, index) => [size.amount.toString(), outcomeOf(results[index] as ToolResult<IndicativeQuote>)]));
  const evaluation = evaluate({
    sizes,
    outcomes,
    inputDecimals: position.decimals,
    outputDecimals,
    reference: reference.input,
    tolerance,
  });

  const cg = deps.source();
  const sources: ExitCheck["sources"] = {
    reference: referenceSource(deps, position.mint),
    pools: { provider: "coingecko", name: cg.name, url: cg.url, detail: `${cg.detail}: top pools by token address, ${NETWORK}` },
    quotes: { provider: "jupiter", name: "Jupiter", url: "https://jup.ag", detail: "Swap API v2 order, quote only: no wallet named, nothing signable" },
    balance:
      position.kind === "holding"
        ? ({ provider: "solana", name: "Solana RPC", url: "https://solana.com/docs/rpc", detail: "The wallet's balance at confirmed commitment" } satisfies SourceRef)
        : null,
  };

  return {
    kind: "exit_check",
    estimate: "indicative",
    status: checkStatus(evaluation.steps, reference.reference.status, pools.status),
    checkedAt: new Date(deps.now()).toISOString(),
    position,
    output: { mint: USDC_MINT, symbol: "USDC", decimals: outputDecimals },
    tolerance: { bps: toDecimalString(tolerance) },
    reference: reference.reference,
    pools,
    steps: evaluation.steps,
    passing: evaluation.passing,
    passingGap: evaluation.passingGap,
    sources,
    ...(shares === null ? {} : { shares }),
  };
}

/* ---------------------------------------------------------------------------
   The wallet scan
--------------------------------------------------------------------------- */

export interface ScanDeps extends CheckDeps {
  /** The wallet's native balance in lamports. */
  readSol: (owner: string) => Promise<bigint>;
  /** Every token the wallet holds, raw, from one read. */
  readTokens: (owner: string) => Promise<RawHolding[]>;
  /** Names for mints: Elyra's list, then Jupiter's verified index, else none. */
  describe: (mints: readonly string[]) => Promise<Map<string, Described>>;
}

/** Names for many mints with one read of Jupiter's verified index. */
export async function describeMints(mints: readonly string[]): Promise<Map<string, Described>> {
  const out = new Map<string, Described>();
  const unlisted: string[] = [];
  for (const mint of mints) {
    const listed = assetByMint(mint);
    if (listed !== null) out.set(mint, { symbol: listed.symbol, name: listed.name, verified: true, ...shareTickerOf(mint) });
    else unlisted.push(mint);
  }
  const indexed = unlisted.length === 0 ? new Map() : await resolveTokens(unlisted, { priced: false }).catch(() => new Map());
  for (const mint of unlisted) {
    const entry = indexed.get(mint);
    out.set(mint, entry === undefined ? { symbol: null, name: null, verified: false } : { symbol: entry.symbol, name: entry.name, verified: true });
  }
  return out;
}

export const liveScanDeps: ScanDeps = {
  ...liveDeps,
  readSol: async (owner) => BigInt((await readSolHolding(owner)).amount),
  readTokens: readTokenHoldings,
  describe: describeMints,
};

/** Without a key CoinGecko's aggregate takes one address per request, so a scan asks it about this many at most. */
const KEYLESS_AGGREGATE_LIMIT = 4;

/**
 * Up to SCAN_LIMIT of the wallet's holdings, each quoted for its full exit
 * and ranked by what leaving it costs. The balances are read once, priced in
 * one batched CoinGecko read, and quoted two at a time.
 */
export async function runExitScan(owner: string, tolerance: Dec, outputDecimals: number, deps: ScanDeps = liveScanDeps): Promise<ExitScan> {
  const [lamports, tokens] = await Promise.all([deps.readSol(owner), deps.readTokens(owner)]);
  const balanceReadAt = new Date(deps.now()).toISOString();
  const names = await deps.describe(tokens.map((token) => token.mint).filter((mint) => mint !== USDC_MINT));
  const candidates = scanCandidates({
    lamports,
    tokens,
    describe: (mint) => names.get(mint) ?? { symbol: null, name: null, verified: false },
    balanceReadAt,
  });

  const ordered = pricingOrder(candidates);
  const priced = ordered.slice(0, SCAN_PRICE_LIMIT);
  const pricedMints = priced.map((position) => position.mint);
  const aggregateMints = deps.source().plan === "keyless" ? pricedMints.slice(0, KEYLESS_AGGREGATE_LIMIT) : pricedMints;
  const batch = candidates.length === 0 ? null : await readReferences(pricedMints, deps, aggregateMints);

  const { scanned, others } = pickScanned(ordered, (position) => referenceValue(position, batch?.chosen.get(position.mint)?.priceUsd ?? null));
  const results = await bounded(scanned, QUOTE_CONCURRENCY, (position) =>
    deps.quote({ inputMint: position.mint, outputMint: USDC_MINT, amount: position.amount }),
  );

  const rows: ScanRow[] = scanned.map((position, index) => {
    const reference = batch === null ? { status: "error" as const, input: { status: "error" as const, tokenUsd: null, usdcUsd: null } } : referenceFor(batch, position.mint);
    const { steps } = evaluate({
      sizes: [{ percents: [100], amount: BigInt(position.amount) }],
      outcomes: new Map([[position.amount, outcomeOf(results[index] as ToolResult<IndicativeQuote>)]]),
      inputDecimals: position.decimals,
      outputDecimals,
      reference: reference.input,
      tolerance,
    });
    const step = steps[0] as ExitStep;
    return { position, token: batch?.chosen.get(position.mint) ?? null, step, state: scanState(step, reference.status) };
  });

  const answered = rows.some((row) => row.state !== "unavailable");
  const failed = rows.some((row) => row.state === "unavailable") || (batch !== null && (batch.error !== null || batch.failures.length > 0));
  const status: ExitScan["status"] = rows.length > 0 && !answered && batch?.error !== null ? "unavailable" : failed ? "partial" : "complete";

  return {
    kind: "exit_scan",
    estimate: "indicative",
    status,
    checkedAt: new Date(deps.now()).toISOString(),
    owner,
    balanceReadAt,
    output: { mint: USDC_MINT, symbol: "USDC", decimals: outputDecimals },
    tolerance: { bps: toDecimalString(tolerance) },
    limit: SCAN_LIMIT,
    usdc: batch?.usdc ?? null,
    reference: { fetchedAt: batch?.fetchedAt ?? null, failures: batch?.failures ?? [], error: batch?.error ?? null },
    rows: rankRows(rows),
    others,
    sources: {
      reference: {
        provider: "coingecko",
        name: "CoinGecko API",
        url: "https://www.coingecko.com/en/api",
        detail: `Powered by CoinGecko API: the aggregated price by ${NETWORK} contract address, else the on-chain price (${deps.source().name})`,
      },
      quotes: { provider: "jupiter", name: "Jupiter", url: "https://jup.ag", detail: "Swap API v2 order, quote only, the full holding: no wallet named, nothing signable" },
      balance: { provider: "solana", name: "Solana RPC", url: "https://solana.com/docs/rpc", detail: "The wallet's balances at confirmed commitment" },
    },
  };
}
