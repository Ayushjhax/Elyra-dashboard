/* ---------------------------------------------------------------------------
   Exit Watch's contract: what POST /api/exit-watch/check returns. Pure types.

   Amounts are base units in decimal strings ("1500000"), with the same
   amount in token units beside them ("1.5"). Money and ratios are decimal
   strings, never floats, and are rounded only where they are shown. Every
   figure carries where it came from and when.

   An exit check is an ESTIMATE. Its quotes come from Jupiter's quote-only
   order (no wallet named, nothing signable) and say what the market would
   pay at the moment of asking. An executable order is a separate thing,
   built fresh for the person's wallet in the swap dialog.
--------------------------------------------------------------------------- */

/** Where a figure came from, and the link its attribution asks for. */
export interface SourceRef {
  provider: "coingecko" | "jupiter" | "solana" | "pyth" | "yahoo";
  name: string;
  url: string;
  /** What exactly was asked, in words — an endpoint, a plan. */
  detail: string;
}

/**
 * One CoinGecko price for one token, as read. CoinGecko prices a Solana
 * token two ways: `aggregate`, its cross-venue price matched by contract
 * address (`/simple/token_price/solana`), and `onchain`, the price of the
 * pool GeckoTerminal picks (`/onchain/simple/networks/solana/token_price`).
 */
export interface PriceRead {
  basis: "aggregate" | "onchain";
  mint: string;
  /** USD per token, exactly as CoinGecko sent it. */
  priceUsd: string;
  /**
   * When the price was last true: the last trade in the pool that priced it
   * when CoinGecko says (`observedBy: "provider"`), else when Elyra fetched it.
   */
  observedAt: string;
  observedBy: "provider" | "fetch";
  stale: boolean;
  /** Summed across the token's pools, USD, as CoinGecko reports it. On-chain reads only. */
  reserveUsd: string | null;
  volume24hUsd: string | null;
  change24hPct: string | null;
}

export type ReferenceStatus = "fresh" | "stale" | "missing" | "error";

export interface ExitReference {
  /**
   * `fresh` — both prices chosen and recent. `stale` — chosen, but older
   * than Exit Watch accepts as a benchmark. `missing` — CoinGecko answered
   * without one of them. `error` — every read failed.
   */
  status: ReferenceStatus;
  /**
   * The price the check used for the token: the fresh aggregate, else the
   * fresh on-chain price, else the more recent of the two, marked stale.
   */
  token: PriceRead | null;
  /** USDC's own dollar price, chosen the same way, so proceeds in USDC are compared in dollars. */
  usdc: PriceRead | null;
  /** Every price read, used or not — the on-chain ones carry reserves and volume. */
  reads: PriceRead[];
  /** A read that failed while another answered. */
  failures: { basis: "aggregate" | "onchain"; code: string; message: string }[];
  /** When Elyra last read CoinGecko for these. */
  fetchedAt: string | null;
  /** CoinGecko's page for the token's on-chain data. */
  url: string;
  /** Set only when every read failed. */
  error: { code: string; message: string } | null;
}

export interface PoolRef {
  /** CoinGecko's id, e.g. "solana_EP2i…". */
  id: string;
  address: string;
  name: string;
  dex: { id: string; name: string | null } | null;
  baseTokenAddress: string | null;
  quoteTokenAddress: string | null;
  reserveUsd: string | null;
  volume24hUsd: string | null;
  transactions24h: { buys: number; sells: number; buyers: number | null; sellers: number | null } | null;
  /** The last hour's trades, when CoinGecko reports them. */
  transactions1h: { buys: number; sells: number; buyers: number | null; sellers: number | null } | null;
  volume1hUsd: string | null;
  priceChange24hPct: string | null;
  createdAt: string | null;
  /** The pool's page on GeckoTerminal. */
  url: string;
  /** The pool's account on Solscan. */
  accountUrl: string;
}

/**
 * One add or remove of liquidity, exactly as CoinGecko recorded it from the
 * chain: amounts always positive (`kind` is the direction), in whole tokens,
 * with the transaction that did it.
 */
export interface LiquidityEventRef {
  id: string;
  kind: "add" | "remove";
  at: string;
  txHash: string;
  txUrl: string;
  fromAddress: string | null;
  baseTokenAddress: string | null;
  baseTokenAmount: string;
  quoteTokenAddress: string | null;
  quoteTokenAmount: string;
  /** USD at the event's own prices. */
  volumeUsd: string | null;
}

/**
 * A top pool's recorded liquidity events.
 *
 * `ok` — events returned. `empty` — CoinGecko records this pool and has no
 * events for it (since May 2026). `plan` — the configured CoinGecko key's
 * plan does not include events, so none were asked for. `refused` —
 * CoinGecko refused the request on this plan. `unsupported` — CoinGecko
 * answered that it does not record this pool. `error` — the read failed.
 */
export type PoolEventsStatus = "ok" | "empty" | "plan" | "refused" | "unsupported" | "error";

export interface PoolEvents {
  pool: string;
  dexId: string;
  status: PoolEventsStatus;
  /** Newest first, one page. */
  events: LiquidityEventRef[];
  /** CoinGecko holds older events than these. */
  more: boolean;
  fetchedAt: string | null;
  error: { code: string; message: string } | null;
}

export interface ExitPools {
  status: "ok" | "empty" | "error";
  /** Top pools by liquidity and volume, as CoinGecko ranks them. */
  pools: PoolRef[];
  /** CoinGecko gives no time for pool figures, so this is when Elyra read them. */
  fetchedAt: string | null;
  error: { code: string; message: string } | null;
  /**
   * Liquidity events for the highest-ranked top pools on a DEX CoinGecko
   * records them for (lib/exitWatch/evidence.ts), at most a few. Empty when
   * no top pool is on such a DEX. Absent in a check saved before events were
   * read.
   */
  events?: PoolEvents[];
}

/**
 * What one size came to.
 *
 * `quoted` — Jupiter priced it. `zero_size` — the share of the position is
 * less than one base unit, so there is nothing to sell. `below_minimum` —
 * Jupiter priced a larger size but not this one, which is its floor, not a
 * missing market. `no_route` — no route at this size and none larger.
 * `rate_limited` and `error` — the question could not be asked; the rest of
 * the check stands.
 */
export type StepStatus = "quoted" | "zero_size" | "below_minimum" | "no_route" | "rate_limited" | "error";

export interface IndicativeQuoteRef {
  /** USDC base units Jupiter expects to deliver, its fee already taken. */
  outAmount: string;
  outAmountDecimal: string;
  /** Jupiter's worst case after its own slippage setting, base units. */
  minOutAmount: string | null;
  router: string | null;
  routeLabels: string[];
  /** Jupiter's total fee rate for this route, already inside `outAmount`. */
  feeBps: number | null;
  feeMint: string | null;
  /** Jupiter's own estimate, in percent. */
  priceImpactPct: string | null;
  /** Jupiter's id for this quote — a reference, never something to execute. */
  requestId: string | null;
  /**
   * Network fees, only when Jupiter priced them for this order (it does not
   * for a quote with no wallet named). Never inside `outAmount`, and never
   * subtracted from any figure here: shown beside them.
   */
  networkFees: NetworkFees | null;
  quotedAt: string;
}

/** Solana network fees as Jupiter states them, in lamports. */
export interface NetworkFees {
  signatureLamports: string;
  prioritizationLamports: string;
  rentLamports: string;
  totalLamports: string;
  payer: string | null;
}

export interface ExitStep {
  /** Which shares of the position this size stands for — several when they round to the same units. */
  percents: number[];
  amount: string;
  amountDecimal: string;
  status: StepStatus;
  quote: IndicativeQuoteRef | null;
  /** amount × CoinGecko token/USD. */
  referenceUsd: string | null;
  /** Jupiter's expected USDC × CoinGecko USDC/USD. */
  quotedUsd: string | null;
  /** referenceUsd − quotedUsd, signed: negative when the quote beats the reference. */
  differenceUsd: string | null;
  /** differenceUsd / referenceUsd × 10,000, signed, rounded to eight places (trailing zeros dropped). */
  shortfallBps: string | null;
  /** Decided on the exact figure, not the printed one. Null when there is nothing to decide on. */
  withinTolerance: boolean | null;
  error: { code: string; message: string } | null;
}

export type CheckStatus = "complete" | "partial" | "unavailable";

/** Why there is no passing size. */
export type PassingGap = "stale_reference" | "no_reference" | "none_quoted" | "none_within_tolerance";

export interface ExitPosition {
  kind: "holding" | "sample";
  /** Set for a sample. */
  sampleId: string | null;
  /** The mint priced and quoted. Native SOL is quoted as wrapped SOL's mint. */
  mint: string;
  native: boolean;
  /** A symbol from a verified list, else null — an unverified token is named by its address. */
  symbol: string | null;
  name: string | null;
  verified: boolean;
  /** The share behind a verified tokenized share (NVDA for NVDAX), for its company mark. Absent otherwise. */
  shareTicker?: string;
  decimals: number;
  /** What the check sizes: what one swap from this wallet can spend, or the sample's quantity. */
  amount: string;
  amountDecimal: string;
  /** Everything the wallet holds of it, when that differs from what one swap can spend. */
  heldAmount: string | null;
  /** SOL kept back for network fees and the USDC account's rent. Null for a token. */
  reservedAmount: string | null;
  /** True for a sample: the quantity is illustrative, not anyone's holding. */
  illustrative: boolean;
  /** When the wallet balance was read, for a holding. */
  balanceReadAt: string | null;
}

export interface ExitCheck {
  kind: "exit_check";
  /** Always: these are quotes, not orders. */
  estimate: "indicative";
  status: CheckStatus;
  checkedAt: string;
  position: ExitPosition;
  output: { mint: string; symbol: "USDC"; decimals: number };
  tolerance: { bps: string };
  reference: ExitReference;
  pools: ExitPools;
  steps: ExitStep[];
  /** The largest tested size whose shortfall is at or under tolerance. */
  passing: { percents: number[]; amount: string; amountDecimal: string; shortfallBps: string } | null;
  passingGap: PassingGap | null;
  sources: { reference: SourceRef; pools: SourceRef; quotes: SourceRef; balance: SourceRef | null };
  /** Set only for a tokenized share on Elyra's verified list (lib/exitWatch/shares.ts). Context: never part of the shortfall. */
  shares?: ShareReference;
}

/**
 * What a tokenized share stands for, beside its exit check. The benchmark
 * stays CoinGecko's price of the token; everything here is context, and each
 * part fails alone.
 */
export interface ShareReference {
  issuer: "backed" | "ondo";
  /** The US share's ticker. */
  ticker: string;
  /** Shares per token: the mint's Token-2022 multiplier in force at `readAt`, as the mint states it; "1" when it has none. Null if the mint could not be read. */
  multiplier: string | null;
  /** Whether the mint carries a multiplier at all. */
  scaled: boolean;
  /** A different multiplier the mint has scheduled, and from when. */
  next: { multiplier: string; from: string } | null;
  /** The position in shares, at `multiplier`. */
  shares: string | null;
  /** When the mint was read. */
  readAt: string | null;
  mintError: { code: string; message: string } | null;
  /** The share's own price: a separate reference, with its source, time and market session. */
  share: {
    priceUsd: string;
    source: "pyth" | "yahoo";
    /** The feed read, e.g. Equity.US.NVDA/USD. */
    feed: string;
    publishedAt: string;
    /** "regular", or the session the source reports outside it. */
    session: string | null;
    /** The position's shares at this price. */
    positionUsd: string | null;
  } | null;
  shareError: { code: string; message: string } | null;
  sources: { multiplier: SourceRef; share: SourceRef | null };
}

/* ---------------------------------------------------------------------------
   The wallet scan: what POST /api/exit-watch/scan returns.

   One full-exit quote per holding, for at most a handful of holdings, so a
   trader sees which positions are hardest to leave before opening any one
   of them for its full curve. Each row stands alone: there is no total,
   because routes share liquidity and five exits added together are not one
   exit's figure.
--------------------------------------------------------------------------- */

/**
 * How one holding came out of a scan.
 *
 * `measured` — Jupiter quoted the whole holding and CoinGecko's price is
 * fresh. `stale_reference` — both read, but CoinGecko's price is too old to
 * judge against. `unpriced` — Jupiter quoted it, CoinGecko has no price.
 * `no_route` — no route for the whole holding. `unavailable` — the quote
 * could not be asked (rate limit, outage).
 */
export type ScanState = "measured" | "stale_reference" | "unpriced" | "no_route" | "unavailable";

export interface ScanRow {
  position: ExitPosition;
  /** The CoinGecko price chosen for the token, or null when it has none. */
  token: PriceRead | null;
  /** The full-exit size, evaluated exactly as a check's 100% step. */
  step: ExitStep;
  state: ScanState;
}

export interface ExitScan {
  kind: "exit_scan";
  estimate: "indicative";
  status: CheckStatus;
  checkedAt: string;
  /** The session's own wallet — the only one a scan reads. */
  owner: string;
  balanceReadAt: string;
  output: { mint: string; symbol: "USDC"; decimals: number };
  tolerance: { bps: string };
  /** How many holdings one scan quotes. */
  limit: number;
  /** CoinGecko's USDC price, chosen as in a check and shared by every row. */
  usdc: PriceRead | null;
  /** The batched CoinGecko reads behind every row. */
  reference: { fetchedAt: string | null; failures: ExitReference["failures"]; error: { code: string; message: string } | null };
  /** Worst exit first; then unpriced, unroutable and unavailable rows, each labelled. */
  rows: ScanRow[];
  /**
   * Eligible holdings this run did not quote, largest CoinGecko value first —
   * each can still be opened for its own check.
   */
  others: { position: ExitPosition; referenceUsd: string | null }[];
  sources: { reference: SourceRef; quotes: SourceRef; balance: SourceRef };
}

/* ---------------------------------------------------------------------------
   Size a buy: what POST /api/exit-watch/size returns.

   For each USDC amount, two indicative quotes at current market conditions:
   USDC → token, then token → USDC for EXACTLY the token base units the first
   quote returned. The gap is what a buy-then-sell would lose (or gain) at
   this moment, in USDC and as a share of the input. Nothing here is an
   order, and Solana network fees are outside every figure — shown beside
   them only when Jupiter priced them.
--------------------------------------------------------------------------- */

/**
 * One leg's outcome. `not_asked` — the sell leg when the buy leg returned
 * nothing to sell. The rest mean what they mean for an exit step.
 */
export type LegStatus = "quoted" | "below_minimum" | "no_route" | "rate_limited" | "error" | "not_asked";

export interface RoundTripLeg {
  /** `buy`: USDC → token. `sell`: token → USDC. */
  side: "buy" | "sell";
  inputMint: string;
  outputMint: string;
  status: LegStatus;
  /** Base units asked: the USDC input, or the buy leg's exact output. Null when the leg was not asked. */
  inAmount: string | null;
  inAmountDecimal: string | null;
  quote: IndicativeQuoteRef | null;
  error: { code: string; message: string } | null;
}

/** Base units and the same amount in token units. */
export interface Amount {
  amount: string;
  amountDecimal: string;
}

export interface RoundTripRow {
  /** The USDC put in. */
  input: Amount;
  /** `complete` — both legs quoted. `sell_failed` — bought, but the sale back was not quoted. `buy_failed` — nothing to sell. */
  status: "complete" | "sell_failed" | "buy_failed";
  buy: RoundTripLeg;
  sell: RoundTripLeg;
  /** The buy leg's output: what the input would buy now. */
  tokens: Amount | null;
  /** The sell leg's output: what selling those exact tokens would return now. */
  proceeds: Amount | null;
  /**
   * input − proceeds, signed: positive is what the round trip loses,
   * negative is a round trip that returns more than it costs. `bps` and
   * `pct` are of the input, rounded to eight places (trailing zeros
   * dropped); the verdict is decided on the exact amounts.
   */
  gap: (Amount & { bps: string; pct: string }) | null;
  /** gap ≤ tolerance, exactly. Null when there is no gap. */
  withinTolerance: boolean | null;
  /**
   * Where the gap sits, against CoinGecko's prices: what the tokens are worth
   * against what was paid (buy leg) and against what came back (sell leg).
   * Both in USD; the two add up to the gap in USD. Null without a price.
   */
  split: { inputUsd: string; tokensUsd: string; proceedsUsd: string; buyUsd: string; sellUsd: string; buyBps: string; sellBps: string } | null;
}

export interface RoundTripEstimate {
  kind: "round_trip";
  estimate: "indicative";
  /** Two quotes per row, each at current market conditions. */
  legs: 2;
  status: CheckStatus;
  checkedAt: string;
  token: {
    mint: string;
    native: boolean;
    symbol: string | null;
    name: string | null;
    verified: boolean;
    shareTicker?: string;
    decimals: number;
    /** Set for a demo sample; its USDC inputs are fixed and labelled. */
    sampleId: string | null;
    illustrative: boolean;
  };
  input: { mint: string; symbol: "USDC"; decimals: number };
  tolerance: { bps: string };
  /** CoinGecko's prices for the token and USDC, for the split only: the gap itself is USDC in against USDC out. */
  reference: ExitReference;
  /** Ascending by input. A failed row stands beside the others; it never blanks them. */
  rows: RoundTripRow[];
  /** Always false: no figure here includes Solana network fees. A leg carries them when Jupiter priced them. */
  networkFeesIncluded: false;
  sources: { reference: SourceRef; quotes: SourceRef };
}

/* ---------------------------------------------------------------------------
   Saved checks: what GET/POST /api/exit-watch/snapshots carry.

   A saved check is an exit check exactly as the server computed it, kept for
   the account that ran it. The server seals each result it sends to a
   signed-in person (lib/exitWatch/seal.ts) and stores only a result whose
   seal is its own, for that account, so nothing in the store was written
   by a browser.
--------------------------------------------------------------------------- */

/** An exit check as POST /api/exit-watch/check returns it: the check, and its seal when the caller is signed in. */
export type SealedExitCheck = ExitCheck & { seal?: string | null };

export interface SavedCheck {
  id: string;
  /** The chain the check priced on, as stored. Exit Watch checks Solana only. */
  chain: "solana";
  /** When it was saved; the figures are as of `check.checkedAt`. */
  savedAt: string;
  /** SHA-256 of the check's canonical JSON — what the seal covered and what dedupes it. */
  digest: string;
  check: ExitCheck;
}
