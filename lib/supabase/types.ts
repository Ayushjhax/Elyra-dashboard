/* ---------------------------------------------------------------------------
   The database, as TypeScript.

   Hand-written rather than generated, because generation needs a live project
   and this has to compile before anyone has provisioned one. It mirrors
   supabase/migrations/0001_init.sql exactly — when that file changes, this one
   changes with it in the same commit.
--------------------------------------------------------------------------- */

import type { ConnectedExchange } from "@/lib/connections/types";
import type { ReferralStatus } from "@/lib/referrals/types";

import type { PreparedActionSurface } from "@/lib/actions/types";

export type Surface = "web" | "telegram";
export type MessageRole = "user" | "assistant" | "tool";
export type ExchangeId = ConnectedExchange;

export interface Profile {
  id: string;
  privy_did: string;
  /** Permanent, unique, generated server-side. Null until first issued. */
  referral_code: string | null;
  /** EVM. Hyperliquid's portfolio endpoint is keyed by one of these. */
  wallet_address: string | null;
  /** This app's native chain, and what the UI shows. */
  solana_address: string | null;
  display_name: string | null;
  created_at: string;
  /** The prediction-market proxy wallet. Not the EOA — see lib/prediction/account.ts. */
  polymarket_address?: string | null;
  polymarket_verified_at?: string | null;
}

export interface ExchangeAccount {
  id: string;
  user_id: string;
  exchange: ExchangeId;
  label: string | null;
  api_key_enc: string | null;
  api_secret_enc: string | null;
  passphrase_enc: string | null;
  wallet_address: string | null;
  key_last_four: string | null;
  created_at: string;
}

export interface WatchlistRow {
  user_id: string;
  symbol: string;
  added_at: string;
  /** Order in the list, from 0. Null only on a row written before 0014 ran. */
  position: number | null;
}

/* ---------------------------------------------------------------------------
   The Android app (0014)
--------------------------------------------------------------------------- */

export interface PushDeviceRow {
  id: string;
  user_id: string;
  /** Unique: a phone's token belongs to one account at a time. */
  expo_push_token: string;
  platform: "android" | "ios";
  app_version: string;
  device_name: string | null;
  created_at: string;
  last_seen_at: string;
  /** Set when Expo reports the device unregistered; cleared on re-registration. */
  disabled_at: string | null;
  disabled_reason: string | null;
}

export type { NotificationKind } from "@/lib/notifications/types";
import type { NotificationKind } from "@/lib/notifications/types";

/** A push Expo accepted, waiting for its receipt (0015). The id is Expo's. */
export interface PushTicketRow {
  id: string;
  device_id: string;
  notification_id: string | null;
  created_at: string;
  checked_at: string | null;
  receipt_status: string | null;
  receipt_message: string | null;
}

/* Trading automation (0018). Numeric columns may come back as string or number. */
export interface TradingSettingsRow {
  user_id: string;
  paused: boolean;
  daily_loss_limit_usd: string | number;
  max_open_positions: number;
  updated_at: string;
}

export interface TradingAgentRow {
  user_id: string;
  network: "mainnet" | "testnet";
  account_address: string;
  agent_address: string;
  agent_key: string;
  approval_nonce: string | number;
  approved_at: string | null;
  created_at: string;
}

export interface TradingRuleRow {
  id: string;
  user_id: string;
  name: string;
  /** 0019; "long" for every rule made before it. */
  side: "long" | "short";
  coin: string;
  strategy_id: string;
  params: Record<string, number>;
  interval: string;
  size_usd: string | number;
  leverage: number;
  take_profit_pct: string | number;
  stop_loss_pct: string | number;
  mode: "paper" | "live";
  enabled: boolean;
  last_signal_at: string | null;
  last_checked_at: string | null;
  last_note: string | null;
  created_at: string;
  updated_at: string;
  /** 0029: the rule set it belongs to, if any. */
  set_id?: string | null;
}

/* The paper account (0032). Its balance is derived from trading_positions, never stored. */
export interface PaperAccountRow {
  user_id: string;
  starting_usd: string | number;
  started_at: string;
  active: boolean;
  resets: number;
  created_at: string;
  updated_at: string;
}

/* Copy trading (0029). */
export interface TradingRuleSetRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  published: boolean;
  house: boolean;
  created_at: string;
  updated_at: string;
}

export interface CopyFollowRow {
  id: string;
  user_id: string;
  set_id: string;
  size_usd: string | number;
  max_leverage: number;
  mode: "paper" | "live";
  max_drift_pct: string | number;
  enabled: boolean;
  last_checked_at: string | null;
  last_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface TradingPositionRow {
  id: string;
  user_id: string;
  rule_id: string | null;
  rule_name: string;
  mode: "paper" | "live";
  network: string | null;
  coin: string;
  side: "long" | "short";
  size: string | number;
  entry_price: string | number;
  take_profit: string | number;
  stop_loss: string | number;
  signal_at: string;
  entry_reason: string | null;
  entry_cloid: string | null;
  tp_cloid: string | null;
  sl_cloid: string | null;
  status: "opening" | "open" | "closed" | "failed";
  exit_price: string | number | null;
  exit_reason: string | null;
  realised_pnl_usd: string | number | null;
  error: string | null;
  opened_at: string;
  closed_at: string | null;
  /** 0020: the leverage it was opened at; null for rows from before. */
  leverage: number | null;
  /** 0020: a rule's entry or a limit order's fill; 0025: a fund's order; 0029: a copy of a leader's entry. */
  origin: "rule" | "order" | "fund" | "copy";
  /** 0025: the AI fund this position belongs to; null for everything else. */
  fund_id?: string | null;
  /** 0028: the mid when the entry was sent; null for rows from before. */
  expected_price?: string | number | null;
  /** 0028: the size it opened at; `size` is what is still open. */
  original_size?: string | number | null;
  /** 0028: [{ at, size, price, pnlUsd, reason }], in order. */
  partial_closes?: unknown;
  /** 0028: the partial closes' result after fees, so far. */
  realised_partial_usd?: string | number | null;
  /** 0029: the rule set whose rule entered it, tagged at entry. */
  set_id?: string | null;
  /** 0029: the follow that copied it, and the leader's position it copies. */
  copy_id?: string | null;
  leader_position_id?: string | null;
}

/* Elyra Arena (0021). Numeric columns may come back as string or number. */
export interface TradeReviewRow {
  id: string;
  user_id: string;
  position_id: string;
  label: "brilliant" | "great" | "good" | "inaccuracy" | "mistake" | "blunder";
  facts: Record<string, unknown>;
  coaching: string;
  coaching_model: string;
  created_at: string;
}

export interface ArenaProfileRow {
  user_id: string;
  handle: string | null;
  public: boolean;
  /* The ladders' columns (0036), refreshed from the answers and the calls. */
  puzzle_rating: string | number | null;
  puzzle_played: number;
  calls_settled: number;
  calls_brier: string | number | null;
  created_at: string;
  updated_at: string;
}

export interface ArenaGroupRow {
  id: string;
  name: string;
  invite_code: string;
  owner_id: string;
  created_at: string;
}

export interface ArenaGroupMemberRow {
  group_id: string;
  user_id: string;
  joined_at: string;
}

export interface ArenaCallRow {
  id: string;
  user_id: string;
  market: string;
  direction: "above" | "below";
  price: string | number;
  resolves_at: string;
  confidence: number;
  visibility: "private" | "groups" | "public";
  statement: string;
  receipt: string;
  created_at: string;
  status: "open" | "hit" | "miss" | "void";
  settled_price: string | number | null;
  settled_source: string | null;
  settled_at: string | null;
  brier: string | number | null;
  card: string | null;
  card_model: string | null;
  onchain_signature: string | null;
}

export interface ArenaCallBackingRow {
  id: string;
  call_id: string;
  user_id: string;
  stance: "tail" | "fade";
  points: number;
  week: string;
  settled_points: number | null;
  created_at: string;
}

export interface ArenaPuzzleDayRow {
  puzzle_date: string;
  number: number;
  market: string;
  interval: string;
  ends_at: string;
  visible: unknown;
  outcome: "up" | "down";
  change_pct: string | number;
  reveal: unknown;
  bot_direction: "up" | "down";
  bot_correct: boolean;
  bot_rating: string | number;
  created_at: string;
}

export interface ArenaPuzzleAnswerRow {
  user_id: string;
  puzzle_date: string;
  direction: "up" | "down";
  confidence: number;
  correct: boolean;
  rating_before: string | number;
  rating_after: string | number;
  streak: number;
  created_at: string;
}

/* Arena leagues (0036): fantasy sport, played with markets. */
export interface ArenaLeagueRow {
  id: string;
  name: string;
  invite_code: string;
  owner_id: string;
  roster_size: number;
  rounds: number;
  round_days: number;
  pick_seconds: number;
  status: "forming" | "drafting" | "active" | "done";
  draft_started_at: string | null;
  season_starts_at: string | null;
  notified_pick: number | null;
  champion_id: string | null;
  created_at: string;
}

export interface ArenaLeagueManagerRow {
  league_id: string;
  user_id: string;
  draft_slot: number | null;
  joined_at: string;
}

export interface ArenaLeaguePickRow {
  league_id: string;
  pick: number;
  user_id: string;
  market: string;
  auto: boolean;
  picked_at: string;
}

export interface ArenaLeagueSlotRow {
  id: string;
  league_id: string;
  user_id: string;
  market: string;
  from_round: number;
  to_round: number | null;
  via: "draft" | "free_agent";
  created_at: string;
}

export interface ArenaLeagueMatchupRow {
  league_id: string;
  round: number;
  home_id: string;
  away_id: string | null;
  home_pct: string | number | null;
  away_pct: string | number | null;
  result: "home" | "away" | "tie" | "void" | null;
  facts: Record<string, unknown> | null;
  settled_at: string | null;
}

export interface ArenaLeagueRecapRow {
  league_id: string;
  round: number;
  text: string;
  model: string;
  facts: string[];
  created_at: string;
}

export interface ArenaMarketOpenRow {
  market: string;
  day: string;
  open: string | number;
  created_at: string;
}

/* The Desk (0037): a committee of models that forecasts and is scored. */
export interface DeskRunRow {
  id: string;
  user_id: string;
  market: string;
  horizon: string;
  start_price: string | number;
  resolves_at: string;
  statement: string;
  note: string | null;
  stage: "facts" | "brief" | "independent" | "review" | "vote" | "memo" | "done" | "failed";
  /** The fact sheet, one `DeskFact` (lib/desk/protocol.ts) a line. */
  facts: unknown[];
  assignments: Record<string, string>;
  weights: Record<string, number>;
  p_independent: string | number | null;
  p_final: string | number | null;
  spread: string | number | null;
  memo: string | null;
  memo_model: string | null;
  dissent: { title: string; p: number } | null;
  status: "open" | "up" | "down" | "void";
  settled_price: string | number | null;
  settled_at: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export interface DeskTurnRow {
  run_id: string;
  seat: string;
  round: "independent" | "review";
  provider: string;
  model: string;
  p: number | null;
  thesis: string;
  note: string;
  changed: boolean | null;
  flagged: boolean;
  error: string | null;
  latency_ms: number | null;
  tokens_in: number | null;
  tokens_out: number | null;
  brier: string | number | null;
  created_at: string;
}

export interface DeskSeatStatsRow {
  seat: string;
  model: string;
  settled: number;
  brier_sum: string | number;
  independent_brier_sum: string | number;
  updated_at: string;
}

/** One of Elyra's AI posts on the events feed (0023). */
export interface EventPostRow {
  id: string;
  post_key: string;
  kind: "hack" | "move" | "onthisday";
  refers_to: string | null;
  title: string;
  body: string;
  facts: string[];
  model: string;
  amount_usd: string | number | null;
  chains: string[];
  source_url: string | null;
  occurred_at: string;
  created_at: string;
}

/** A like or a save on an events-feed item (0023), keyed by the item's key. */
export interface EventMarkRow {
  item_key: string;
  user_id: string;
  mark: "like" | "save";
  created_at: string;
}

/**
 * One day's Daily Briefing (0027). `day` is unique, so the tick writes each
 * day once; a run claims the row as `writing` and publishes it.
 */
export interface DailyBriefingRow {
  day: string;
  status: "writing" | "published";
  attempts: number;
  claimed_at: string;
  published_at: string | null;
  items: unknown;
  extras: unknown;
  model: string | null;
  notes: string[];
  created_at: string;
}

/** A key an outside AI agent uses to read Elyra (0022). Only its hash is stored. */
export interface AgentKeyRow {
  id: string;
  user_id: string;
  name: string;
  prefix: string;
  key_hash: string;
  scopes: ("market" | "account")[];
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

/** An agent key's permissions (0024). */
export interface AgentMandateRow {
  id: string;
  user_id: string;
  key_id: string;
  kinds: ("swap" | "payment" | "perp_order" | "payment_request")[];
  assets: string[] | null;
  per_intent_usd: number | string;
  daily_usd: number | string;
  payees: string[];
  auto_perps: boolean;
  live_perps: boolean;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
  revoked_at: string | null;
}

/** A transaction an agent asked for (0024). */
export interface AgentIntentRow {
  id: string;
  user_id: string;
  key_id: string;
  kind: "swap" | "payment" | "perp_order";
  params: Record<string, unknown>;
  usd_value: number | string | null;
  status: "rejected" | "pending" | "approved" | "executed" | "declined" | "expired" | "failed";
  reasons: string[];
  memo: string | null;
  screening: Record<string, unknown> | null;
  result: Record<string, unknown> | null;
  signature: string | null;
  receipt: string | null;
  created_at: string;
  expires_at: string;
  decided_at: string | null;
  settled_at: string | null;
}

/** One event in an account's agent ledger (0024). */
export interface RailsLedgerRow {
  id: number;
  user_id: string;
  seq: number;
  occurred_at: string;
  actor: string;
  event: string;
  subject_id: string | null;
  body: Record<string, unknown>;
  prev_hash: string;
  hash: string;
  created_at: string;
}

/** A Solana Pay request to be paid in a stablecoin (0024). */
export interface PaymentRequestRow {
  id: string;
  user_id: string;
  key_id: string | null;
  recipient: string;
  mint: string;
  amount_base: string;
  decimals: number;
  label: string;
  memo: string | null;
  reference: string;
  status: "open" | "paid" | "expired" | "cancelled";
  paid_signature: string | null;
  paid_by: string | null;
  paid_at: string | null;
  expires_at: string;
  created_at: string;
}

/* Strategy designs (0030). `design` is a validated StrategyDesign (lib/strategies/spec.ts). */
/* Market reports (0033): deep research the agent wrote, kept to come back to. */
export interface MarketReportRow {
  id: string;
  user_id: string;
  subject: string;
  facts: Record<string, unknown>;
  reply: string | null;
  created_at: string;
  replied_at: string | null;
}

/** One watched size (0039): Exit Watch re-quotes it on the tick and tells the person on a crossing. */
export interface ExitWatchRuleRow {
  id: string;
  user_id: string;
  chain: "solana";
  /** The session's own wallet when the rule was made. */
  owner: string;
  mint: string;
  native: boolean;
  symbol: string | null;
  verified: boolean;
  input_decimals: number;
  output_mint: string;
  output_decimals: number;
  /** Base units, as text. */
  amount: string;
  max_shortfall_bps: number;
  status: "active" | "paused";
  state: "pending" | "within" | "over" | "no_route";
  armed: boolean;
  shortfall_bps: string | null;
  valid_at: string | null;
  evidence: Record<string, unknown> | null;
  checked_at: string | null;
  outcome:
    | "valid"
    | "stale_reference"
    | "no_reference"
    | "reference_error"
    | "rate_limited"
    | "quote_error"
    | "stale_quote"
    | "below_minimum"
    | "balance_short"
    | "balance_unknown"
    | null;
  outcome_detail: string | null;
  balance: string | null;
  balance_short: boolean;
  balance_at: string | null;
  next_due_at: string;
  revision: number;
  crossings: number;
  created_at: string;
  updated_at: string;
}

/** One crossing of a watched size (0039), unique on (rule_id, crossing). */
export interface ExitWatchNoticeRow {
  id: string;
  user_id: string;
  rule_id: string | null;
  crossing: number;
  chain: "solana";
  mint: string;
  native: boolean;
  symbol: string | null;
  verified: boolean;
  input_decimals: number;
  output_decimals: number;
  amount: string;
  max_shortfall_bps: number;
  state: "over" | "no_route";
  shortfall_bps: string | null;
  previous_shortfall_bps: string | null;
  previous_valid_at: string | null;
  evidence: Record<string, unknown>;
  route: string;
  observed_at: string;
  created_at: string;
  delivered_at: string | null;
  channels: Record<string, unknown> | null;
}

export interface ExitWatchSelectionRow {
  id: string;
  user_id: string;
  chain: "solana";
  owner: string;
  mint: string;
  native: boolean;
  symbol: string | null;
  verified: boolean;
  input_decimals: number;
  output_mint: string;
  output_decimals: number;
  amount: string;
  percents: number[];
  check_digest: string;
  checked_at: string;
  tolerance_bps: string;
  reference: Record<string, unknown>;
  indicative: Record<string, unknown>;
  reference_usd: string | null;
  quoted_usd: string | null;
  shortfall_bps: string | null;
  within_tolerance: boolean | null;
  balance: string;
  balance_at: string;
  expires_at: string;
  created_at: string;
}

export interface ExitWatchOrderRow {
  id: string;
  user_id: string;
  selection_id: string;
  owner: string;
  input_mint: string;
  output_mint: string;
  in_amount: string;
  out_amount: string;
  min_out_amount: string | null;
  slippage_bps: number | null;
  price_impact_pct: string | null;
  fee_bps: number | null;
  fee_mint: string | null;
  router: string | null;
  route_labels: string[];
  network_fees: Record<string, unknown> | null;
  request_id: string;
  quoted_at: string;
  expires_at: string;
  transaction_digest: string;
  benchmark: Record<string, unknown> | null;
  status: "previewed" | "submitting" | "submitted" | "failed";
  signature: string | null;
  submitted_at: string | null;
  submitted_digest: string | null;
  same_transaction: boolean | null;
  outcome_at: string | null;
  submit_error: string | null;
  created_at: string;
}

/** An Exit Watch sale's settled on-chain outcome (0041): immutable, one per order and per signature. */
export interface ExitWatchReceiptRow {
  id: string;
  user_id: string;
  order_id: string;
  selection_id: string;
  signature: string;
  owner: string;
  status: "verified" | "failed" | "rejected" | "unsupported";
  code: string | null;
  input_mint: string;
  output_mint: string;
  input_debit: string | null;
  output_credit: string | null;
  fee_lamports: string | null;
  rent_lamports: string | null;
  other_sol_lamports: string | null;
  movements: Record<string, unknown>[];
  onchain_error: Record<string, unknown> | null;
  transaction_digest: string | null;
  slot: number | null;
  block_time: string | null;
  checked_at: string;
  created_at: string;
}

export interface ExitWatchSnapshotRow {
  id: string;
  user_id: string;
  chain: "solana";
  mint: string;
  native: boolean;
  kind: "holding" | "sample";
  sample_id: string | null;
  output_mint: string;
  output_decimals: number;
  checked_at: string;
  tolerance_bps: string;
  /** The whole ExitCheck (lib/exitWatch/types.ts) as the server computed it. */
  result: Record<string, unknown>;
  result_sha256: string;
  created_at: string;
}

export interface StrategyDesignRow {
  id: string;
  user_id: string;
  name: string;
  design: Record<string, unknown>;
  source: "designer" | "library" | "ai";
  result: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

/* Insider watch (0031). Numeric columns may come back as string or number. */
export interface InsiderWalletRow {
  address: string;
  status: "flagged" | "passed";
  reason: string | null;
  first_trade_at: string | null;
  notional_usd: number | string | null;
  window_open: boolean;
  finding: Record<string, unknown> | null;
  detected_at: string;
  updated_at: string;
}

export interface InsiderWatchRow {
  user_id: string;
  min_usd: number | string;
  created_at: string;
  updated_at: string;
}

export interface InsiderScanRow {
  id: string;
  at: string;
  leaderboard_rows: number;
  candidates: number;
  checked: number;
  flagged: number;
  error: string | null;
}

/* Autonomous AI funds (0025). Numeric columns may come back as string or number. */
export interface AiFundRow {
  id: string;
  user_id: string;
  key_id: string | null;
  name: string;
  objective: string;
  mode: "paper" | "live";
  status: "active" | "paused" | "halted" | "winding_down" | "closed";
  markets: string[];
  allow_shorts: boolean;
  max_position_pct: string | number;
  max_gross_exposure: string | number;
  max_leverage: number;
  max_positions: number;
  max_drawdown_pct: string | number;
  daily_loss_pct: string | number;
  hwm_npu: string | number;
  day_start_npu: string | number;
  day_start_on: string | null;
  last_nav: string | number | null;
  last_npu: string | number | null;
  marked_at: string | null;
  halt_reason: string | null;
  predecessor_id: string | null;
  closed_reason: "wound_down" | "graduated" | null;
  final_report: Record<string, unknown> | null;
  manager_seen_at: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
}

export interface AiFundFlowRow {
  id: string;
  fund_id: string;
  user_id: string;
  kind: "subscribe" | "redeem";
  amount_usd: string | number;
  npu: string | number;
  units: string | number;
  created_at: string;
}

export interface AiFundMarkRow {
  fund_id: string;
  user_id: string;
  bucket: string;
  nav: string | number;
  npu: string | number;
  gross_usd: string | number;
  positions: number;
}

export interface AiFundNoteRow {
  id: string;
  fund_id: string;
  user_id: string;
  key_id: string | null;
  position_id: string | null;
  body: string;
  created_at: string;
}

/** A limit order (0020). */
export interface TradingOrderRow {
  id: string;
  user_id: string;
  mode: "paper" | "live";
  network: string | null;
  coin: string;
  side: "long" | "short";
  limit_price: string | number;
  size_usd: string | number;
  leverage: number;
  take_profit: string | number;
  stop_loss: string | number;
  status: "open" | "filled" | "cancelled" | "failed";
  entry_cloid: string | null;
  tp_cloid: string | null;
  sl_cloid: string | null;
  position_id: string | null;
  error: string | null;
  created_at: string;
  filled_at: string | null;
  cancelled_at: string | null;
}

/** One token a proven swap moved into or out of an Intelligent Portfolio (0017). */
export interface PortfolioFillRow {
  id: string;
  user_id: string;
  portfolio_id: string;
  signature: string;
  mint: string;
  /** Signed base units. Numeric in Postgres; PostgREST returns it as a string or number. */
  delta_units: string | number;
  decimals: number;
  created_at: string;
}

/** One entry in the app's inbox. */
export interface NotificationRow {
  id: string;
  user_id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  /** What a tap opens: the route and the ids it needs. */
  data: Record<string, unknown>;
  created_at: string;
  read_at: string | null;
}

export interface TelegramLink {
  id: string;
  user_id: string;
  telegram_user_id: number;
  telegram_chat_id: number;
  telegram_username: string | null;
  linked_at: string;
}

export interface TelegramLinkCode {
  code: string;
  user_id: string;
  expires_at: string;
  consumed_at: string | null;
}

export interface Conversation {
  id: string;
  user_id: string;
  surface: Surface;
  telegram_chat_id: number | null;
  title: string | null;
  created_at: string;
  last_message_at: string;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  user_id: string;
  role: MessageRole;
  content: string | null;
  tool_calls: unknown | null;
  tool_results: unknown | null;
  provider: string | null;
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  latency_ms: number | null;
  created_at: string;
}

export interface AgentRun {
  id: string;
  user_id: string | null;
  conversation_id: string | null;
  surface: string;
  primary_provider: string | null;
  final_provider: string | null;
  fell_back: boolean;
  fallback_reason: string | null;
  tool_iterations: number | null;
  total_latency_ms: number | null;
  error: string | null;
  created_at: string;
}

/**
 * One reading of a user's portfolio value, kept so the performance chart has
 * a real series to draw rather than a reconstruction.
 *
 * Written on read, bucketed — see lib/portfolio/history.ts. Deliberately
 * narrow: this records what the portfolio was WORTH, not what it held. A
 * position-level history is a much larger table and answers a question the
 * chart does not ask.
 */
export interface PortfolioSnapshotRow {
  user_id: string;
  at: string;
  total_value_usd: number;
}

/** One account's daily close, net of flows (0034_portfolio_tracking.sql). */
export interface PortfolioDailyRow {
  user_id: string;
  /** "2026-11-24": the UTC day whose close this approximates. */
  day: string;
  recorded_at: string;
  /** Null when the read was partial. numeric arrives as a string. */
  equity_usd: number | string | null;
  /** Net flow since the previous row; null when unknown. */
  flow_usd: number | string | null;
  flows_complete: boolean;
  notes: string[];
}

/* ---------------------------------------------------------------------------
   Referrals — see supabase/migrations/0006_referrals.sql for why the ledger
   is append-only and why pools are rows rather than a derived count.
--------------------------------------------------------------------------- */

export type PointsEventType = "REFERRAL_ACTIVATED" | "REFERRAL_POOL_BONUS";

export interface PointsLedgerRow {
  id: string;
  user_id: string;
  event_type: PointsEventType;
  /** Signed: a correction is a negative row, never a delete. */
  points: number;
  /** The idempotency key. Unique across the table. */
  source_id: string;
  metadata: unknown;
  created_at: string;
}

export type { ReferralStatus };

export interface ReferralRow {
  id: string;
  referrer_user_id: string;
  /** Unique — the database's "one referrer per user" rule. */
  referred_user_id: string;
  referral_code: string;
  status: ReferralStatus;
  attributed_at: string;
  signed_up_at: string;
  activated_at: string | null;
  rewarded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReferralPoolRow {
  id: string;
  user_id: string;
  pool_number: number;
  /** The target in force when this pool completed, not today's. */
  target: number;
  bonus_points: number;
  bonus_ledger_id: string | null;
  completed_at: string;
  created_at: string;
}

/* ---------------------------------------------------------------------------
   Personalized — see supabase/migrations/0005_personalized.sql for why memory
   and conversation are separate tables rather than one history.
--------------------------------------------------------------------------- */

export type MemoryTypeRow =
  | "concentration_limit"
  | "stablecoin_buffer"
  | "preferred_venue"
  | "leverage_limit"
  | "watch_symbol"
  | "note";

export interface PersonalizedMemoryRow {
  id: string;
  user_id: string;
  type: MemoryTypeRow;
  key: string;
  /** jsonb. Shape depends on `type`; the service validates before writing. */
  value: unknown;
  confidence: number;
  source: "explicit" | "inferred";
  label: string;
  created_at: string;
  updated_at: string;
  confirmed_at: string | null;
}

export interface PersonalizedConversationRow {
  id: string;
  user_id: string;
  title: string;
  /** Rolling summary of everything older than the recent window. */
  summary: string | null;
  created_at: string;
  updated_at: string;
}

export interface PersonalizedMessageRow {
  id: string;
  conversation_id: string;
  user_id: string;
  role: "user" | "assistant";
  content: string;
  /** The validated PersonalizedAnswer. Null on a user turn. */
  structured: unknown | null;
  provider: string | null;
  model: string | null;
  latency_ms: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  created_at: string;
}

export interface MarketCacheRow {
  cache_key: string;
  payload: unknown;
  fetched_at: string;
  expires_at: string;
}

/**
 * An interface re-expressed as an anonymous object type.
 *
 * postgrest-js constrains every table to `Record<string, unknown>`, and
 * TypeScript only gives *type aliases* an implicit index signature — an
 * `interface` never satisfies that constraint, which silently collapses the
 * whole schema to `any` and then to `never` at every call site. Mapping the
 * interface here keeps the readable named types above and still satisfies it.
 */
type Columns<T> = { [K in keyof T]: T[K] };

/** Columns that accept null, and so may always be omitted from an insert. */
type NullableKeys<T> = {
  [K in keyof T]-?: null extends T[K] ? K : never;
}[keyof T];

/**
 * Row shape, an insert shape, and an update shape.
 *
 * `HasDefault` names the columns the database fills in — primary keys and
 * `created_at`. Nullable columns are derived rather than listed: omitting one
 * on insert is always legal, and spelling them out twice would let the two
 * lists drift.
 */
/**
 * One smart-money finding, written by the scheduled EDGAR scan.
 *
 * `edges` and `filings` are JSONB and stay `unknown` here: they are the
 * engine's own shapes, they cross a workspace boundary, and the route
 * validates them at the edge rather than this file asserting a structure it
 * cannot check. A confident type over unvalidated JSON is worse than an
 * honest `unknown`.
 */
export interface SmartMoneyFindingRow {
  id: string;
  ticker: string;
  cik: string;
  company: string;
  logo: string | null;
  kind: string;
  direction: string;
  score: number;
  confidence: number;
  headline: string;
  edges: unknown;
  filings: unknown;
  /** Acceptance timestamp of the newest evidence. Never a filing date. */
  observed_at: string;
  computed_at: string;
  disclaimer: string;
  created_at: string;
  updated_at: string;
}

/* Scout (0035): link reads, auto-buys, Poly baskets. `claims` and `view` are lib/scout types. */
export interface ScoutSourceRow {
  key: string;
  kind: "youtube" | "x" | "article";
  url: string | null;
  title: string | null;
  author: string | null;
  published_at: string | null;
  tier: "primary" | "newsroom" | "unverified";
  party: string | null;
  text_origin: "page" | "page_copy" | "post" | "transcript";
  attention: unknown;
  summary: string | null;
  claims: unknown;
  dropped: number;
  model: string | null;
  read_at: string;
}

export interface ScoutReadRow {
  id: string;
  user_id: string;
  source_key: string;
  view: unknown;
  created_at: string;
}

export interface ScoutRuleRow {
  id: string;
  user_id: string;
  name: string;
  trigger: "smart_money" | "listing";
  side: "long" | "short" | "both";
  coins: string[];
  min_wallets: number;
  size_usd: string | number;
  leverage: number;
  take_profit_pct: string | number;
  stop_loss_pct: string | number;
  max_per_day: number;
  mode: "paper" | "live";
  status: "active" | "paused";
  created_at: string;
  updated_at: string;
}

export interface ScoutFireRow {
  id: string;
  rule_id: string;
  user_id: string;
  signal_key: string;
  trigger: "smart_money" | "listing";
  coin: string;
  side: "long" | "short";
  outcome: "pending" | "opened" | "refused";
  reason: string;
  position_id: string | null;
  created_at: string;
}

export interface PolyBasketRow {
  id: string;
  user_id: string;
  name: string;
  stake_usd: string | number;
  created_at: string;
}

export interface PolyBasketLegRow {
  id: string;
  basket_id: string;
  user_id: string;
  condition_id: string;
  token_id: string;
  outcome: string;
  outcome_index: number;
  question: string;
  slug: string | null;
  event_slug: string | null;
  cost_usd: string | number;
  shares: string | number;
  entry_price: string | number;
  settled: string | number | null;
  settled_at: string | null;
  created_at: string;
}

type Table<Row, HasDefault extends keyof Row> = {
  Row: Columns<Row>;
  Insert: Columns<
    Omit<Row, HasDefault | NullableKeys<Row>> &
      Partial<Pick<Row, HasDefault | NullableKeys<Row>>>
  >;
  Update: Partial<Columns<Row>>;
  Relationships: [];
};

/* ---------------------------------------------------------------------------
   Telegram Capital OS
--------------------------------------------------------------------------- */

export interface PreparedActionRow {
  id: string;
  user_id: string;
  /** Opaque, random, and the only thing a Telegram button carries. */
  token: string;
  kind: string;
  /** The PreparedAction exactly as it was shown. */
  payload: unknown;
  /** Where it was prepared. "app" and "agent" are the Android app's (0014). */
  surface: PreparedActionSurface;
  status: "prepared" | "acknowledged" | "confirmed" | "expired" | "cancelled";
  /** The landed transaction that confirmed it. Null otherwise (0012). */
  confirmed_signature: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface NotificationPreferencesRow {
  user_id: string;
  price_alerts: boolean;
  liquidation_alerts: boolean;
  large_moves: boolean;
  daily_summary: boolean;
  /** Minutes past local midnight. */
  daily_summary_minute: number;
  timezone: string;
  move_threshold_pct: number;
  prediction_alerts: boolean;
  prediction_order_updates: boolean;
  prediction_resolution_alerts: boolean;
  /** Percentage POINTS, not percent-of-percent. */
  prediction_move_threshold_points: number;
  /** Telegram and push for Exit Watch alerts (0039). */
  exit_watch_alerts: boolean;
  created_at: string;
  updated_at: string;
}

export interface BacktestResultRow {
  id: string;
  user_id: string;
  query: string | null;
  instrument: string;
  venue: string;
  timeframe: string;
  strategy_id: string;
  strategy_version: number;
  engine_version: string;
  started_at: string;
  ended_at: string;
  status: string;
  status_detail: string | null;
  config: unknown;
  metrics: unknown;
  trades: unknown;
  equity: unknown;
  robustness: unknown;
  quality: string | null;
  warnings: unknown;
  error: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface ResearchReportRow {
  id: string;
  user_id: string;
  /** What the user asked for, as typed. */
  query: string;
  kind: string;
  subject_name: string | null;
  subject_ticker: string | null;
  subject_cik: string | null;
  period_label: string | null;
  status: string;
  status_detail: string | null;
  quality: string | null;
  /** The full ResearchReportDocument. */
  document: unknown;
  /** Object-storage path. Non-null means a file exists. */
  pdf_path: string | null;
  pdf_bytes: number | null;
  error: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

/* ---------------------------------------------------------------------------
   Prediction market intelligence (migration 0011)
--------------------------------------------------------------------------- */

export interface PredictionSignalRow {
  id: string;
  /** Null for a signal generated by a scan rather than for one person. */
  user_id: string | null;
  market_id: string;
  condition_id: string | null;
  token_id: string;
  strategy_id: string;
  strategy_version: string;
  direction: string;
  strength: string;
  /** The whole PredictionTechnicalSignal, stored as the audit record. */
  signal: unknown;
  status: string;
  entry_filled_at: string | null;
  entry_price: number | null;
  resolved_at: string | null;
  /** Signed probability points from entry. Null until resolved. */
  result_points: number | null;
  generated_at: string;
  expires_at: string | null;
  updated_at: string;
}

export interface PredictionBookSnapshotRow {
  id: number;
  token_id: string;
  market_id: string;
  best_bid: number | null;
  best_ask: number | null;
  midpoint: number | null;
  microprice: number | null;
  spread: number | null;
  bid_depth_1: number | null;
  ask_depth_1: number | null;
  bid_depth_5: number | null;
  ask_depth_5: number | null;
  imbalance_5: number | null;
  /** A snapshot is not a live observation; a pooled sample needs this to split. */
  transport: string;
  recorded_at: string;
}

export interface PredictionAlertRuleRow {
  id: string;
  user_id: string;
  market_id: string;
  token_id: string | null;
  market_question: string | null;
  outcome_label: string | null;
  kind: string;
  /** In the unit the kind implies — see the migration. */
  threshold: number | null;
  signal_id: string | null;
  state: string;
  last_value: number | null;
  triggered_at: string | null;
  cooldown_seconds: number;
  created_at: string;
  updated_at: string;
}

export interface PredictionWatchlistRow {
  user_id: string;
  market_id: string;
  token_id: string | null;
  market_question: string | null;
  added_at: string;
}

export interface PriceAlertRow {
  id: string;
  user_id: string;
  symbol: string;
  direction: "above" | "below";
  target: number;
  created_price: number | null;
  /** Null while armed. Stamped on the first crossing. */
  triggered_at: string | null;
  triggered_price: number | null;
  created_at: string;
}

export interface TelegramNotificationSentRow {
  id: string;
  user_id: string;
  kind: string;
  dedupe_key: string;
  sent_at: string;
}

export interface Database {
  public: {
    Tables: {
      profiles: Table<Profile, "id" | "created_at">;
      smart_money_findings: Table<
        SmartMoneyFindingRow,
        "created_at" | "updated_at"
      >;
      exchange_accounts: Table<ExchangeAccount, "id" | "created_at">;
      watchlist: Table<WatchlistRow, "added_at" | "position">;
      push_devices: Table<
        PushDeviceRow,
        "id" | "device_name" | "created_at" | "last_seen_at" | "disabled_at" | "disabled_reason"
      >;
      notifications: Table<NotificationRow, "id" | "data" | "created_at" | "read_at">;
      app_notification_accounts: Table<{ user_id: string; last_seen_at: string }, "last_seen_at">;
      push_tickets: Table<
        PushTicketRow,
        "notification_id" | "created_at" | "checked_at" | "receipt_status" | "receipt_message"
      >;
      portfolio_fills: Table<PortfolioFillRow, "id" | "created_at">;
      trading_settings: Table<TradingSettingsRow, "paused" | "daily_loss_limit_usd" | "max_open_positions" | "updated_at">;
      trading_agents: Table<TradingAgentRow, "created_at" | "approved_at">;
      trading_rules: Table<
        TradingRuleRow,
        "id" | "side" | "params" | "mode" | "enabled" | "last_signal_at" | "last_checked_at" | "last_note" | "created_at" | "updated_at" | "set_id"
      >;
      trading_positions: Table<
        TradingPositionRow,
        "id" | "side" | "opened_at" | "leverage" | "origin" | "fund_id" | "expected_price" | "original_size" | "partial_closes" | "realised_partial_usd" | "set_id" | "copy_id" | "leader_position_id"
      >;
      paper_accounts: Table<PaperAccountRow, "starting_usd" | "started_at" | "active" | "resets" | "created_at" | "updated_at">;
      trading_rule_sets: Table<TradingRuleSetRow, "id" | "description" | "published" | "house" | "created_at" | "updated_at">;
      copy_follows: Table<
        CopyFollowRow,
        "id" | "mode" | "max_drift_pct" | "enabled" | "last_checked_at" | "last_note" | "created_at" | "updated_at"
      >;
      trade_reviews: Table<TradeReviewRow, "id" | "created_at">;
      arena_profiles: Table<ArenaProfileRow, "handle" | "public" | "puzzle_rating" | "puzzle_played" | "calls_settled" | "calls_brier" | "created_at" | "updated_at">;
      arena_groups: Table<ArenaGroupRow, "id" | "created_at">;
      arena_group_members: Table<ArenaGroupMemberRow, "joined_at">;
      arena_calls: Table<
        ArenaCallRow,
        "id" | "visibility" | "status" | "settled_price" | "settled_source" | "settled_at" | "brier" | "card" | "card_model" | "onchain_signature"
      >;
      arena_call_backings: Table<ArenaCallBackingRow, "id" | "settled_points" | "created_at">;
      arena_puzzle_days: Table<ArenaPuzzleDayRow, "created_at">;
      arena_puzzle_answers: Table<ArenaPuzzleAnswerRow, "created_at">;
      arena_leagues: Table<
        ArenaLeagueRow,
        "id" | "status" | "draft_started_at" | "season_starts_at" | "notified_pick" | "champion_id" | "created_at"
      >;
      arena_league_managers: Table<ArenaLeagueManagerRow, "draft_slot" | "joined_at">;
      arena_league_picks: Table<ArenaLeaguePickRow, "auto">;
      arena_league_slots: Table<ArenaLeagueSlotRow, "id" | "to_round" | "created_at">;
      arena_league_matchups: Table<ArenaLeagueMatchupRow, "away_id" | "home_pct" | "away_pct" | "result" | "facts" | "settled_at">;
      arena_league_recaps: Table<ArenaLeagueRecapRow, "created_at">;
      arena_market_opens: Table<ArenaMarketOpenRow, "created_at">;
      desk_runs: Table<
        DeskRunRow,
        | "id"
        | "note"
        | "stage"
        | "facts"
        | "assignments"
        | "weights"
        | "p_independent"
        | "p_final"
        | "spread"
        | "memo"
        | "memo_model"
        | "dissent"
        | "status"
        | "settled_price"
        | "settled_at"
        | "error"
        | "created_at"
        | "updated_at"
      >;
      desk_turns: Table<DeskTurnRow, "thesis" | "note" | "changed" | "flagged" | "error" | "latency_ms" | "tokens_in" | "tokens_out" | "brier" | "created_at">;
      desk_seat_stats: Table<DeskSeatStatsRow, "settled" | "brier_sum" | "independent_brier_sum" | "updated_at">;
      trading_orders: Table<
        TradingOrderRow,
        "id" | "network" | "entry_cloid" | "tp_cloid" | "sl_cloid" | "position_id" | "error" | "created_at" | "filled_at" | "cancelled_at"
      >;
      telegram_links: Table<TelegramLink, "id" | "linked_at">;
      telegram_link_codes: Table<TelegramLinkCode, "consumed_at">;
      telegram_updates: Table<
        { update_id: number; received_at: string },
        "received_at"
      >;
      conversations: Table<
        Conversation,
        "id" | "created_at" | "last_message_at"
      >;
      messages: Table<MessageRow, "id" | "created_at">;
      agent_runs: Table<AgentRun, "id" | "created_at" | "fell_back">;
      market_cache: Table<MarketCacheRow, "fetched_at">;
      portfolio_snapshots: Table<PortfolioSnapshotRow, "at">;
      portfolio_daily: Table<PortfolioDailyRow, "recorded_at" | "notes" | "flows_complete">;
      points_ledger: Table<PointsLedgerRow, "id" | "created_at" | "metadata">;
      referrals: Table<
        ReferralRow,
        | "id"
        | "status"
        | "attributed_at"
        | "signed_up_at"
        | "activated_at"
        | "rewarded_at"
        | "created_at"
        | "updated_at"
      >;
      referral_pools: Table<
        ReferralPoolRow,
        "id" | "bonus_points" | "bonus_ledger_id" | "completed_at" | "created_at"
      >;
      personalized_memories: Table<
        PersonalizedMemoryRow,
        "id" | "created_at" | "updated_at" | "confidence" | "source" | "confirmed_at"
      >;
      personalized_conversations: Table<
        PersonalizedConversationRow,
        "id" | "created_at" | "updated_at" | "title" | "summary"
      >;
      personalized_messages: Table<
        PersonalizedMessageRow,
        | "id"
        | "created_at"
        | "structured"
        | "provider"
        | "model"
        | "latency_ms"
        | "input_tokens"
        | "output_tokens"
      >;
      prepared_actions: Table<
        PreparedActionRow,
        "id" | "status" | "confirmed_signature" | "created_at" | "updated_at"
      >;
      backtest_results: Table<
        BacktestResultRow,
        | "id"
        | "query"
        | "status"
        | "status_detail"
        | "config"
        | "metrics"
        | "trades"
        | "equity"
        | "robustness"
        | "quality"
        | "warnings"
        | "error"
        | "created_at"
        | "completed_at"
      >;
      research_reports: Table<
        ResearchReportRow,
        | "id"
        | "status"
        | "status_detail"
        | "subject_name"
        | "subject_ticker"
        | "subject_cik"
        | "period_label"
        | "quality"
        | "document"
        | "pdf_path"
        | "pdf_bytes"
        | "error"
        | "created_at"
        | "updated_at"
        | "completed_at"
      >;
      prediction_probability_marks: Table<
        {
          token_id: string;
          market_id: string;
          title: string | null;
          probability: number;
          recorded_at: string;
        },
        "recorded_at"
      >;
      telegram_notification_preferences: Table<
        NotificationPreferencesRow,
        | "prediction_alerts"
        | "prediction_order_updates"
        | "prediction_resolution_alerts"
        | "prediction_move_threshold_points"
        | "exit_watch_alerts"
        | "price_alerts"
        | "liquidation_alerts"
        | "large_moves"
        | "daily_summary"
        | "daily_summary_minute"
        | "timezone"
        | "move_threshold_pct"
        | "created_at"
        | "updated_at"
      >;
      telegram_notifications_sent: Table<
        TelegramNotificationSentRow,
        "id" | "sent_at"
      >;
      price_alerts: Table<
        PriceAlertRow,
        "id" | "created_at" | "created_price" | "triggered_at" | "triggered_price"
      >;
      prediction_signals: Table<
        PredictionSignalRow,
        | "id"
        | "status"
        | "condition_id"
        | "entry_filled_at"
        | "entry_price"
        | "resolved_at"
        | "result_points"
        | "generated_at"
        | "expires_at"
        | "updated_at"
      >;
      prediction_book_snapshots: Table<
        PredictionBookSnapshotRow,
        "id" | "transport" | "recorded_at"
      >;
      prediction_alert_rules: Table<
        PredictionAlertRuleRow,
        | "id"
        | "state"
        | "last_value"
        | "triggered_at"
        | "cooldown_seconds"
        | "created_at"
        | "updated_at"
      >;
      prediction_watchlist: Table<PredictionWatchlistRow, "added_at">;
      usage_counters: Table<
        { user_id: string; day: string; runs: number },
        "runs"
      >;
      agent_keys: Table<AgentKeyRow, "id" | "scopes" | "created_at" | "last_used_at" | "revoked_at">;
      agent_key_usage: Table<{ key_id: string; day: string; calls: number }, "calls">;
      event_posts: Table<EventPostRow, "id" | "refers_to" | "facts" | "amount_usd" | "chains" | "source_url" | "created_at">;
      event_marks: Table<EventMarkRow, "created_at">;
      daily_briefings: Table<
        DailyBriefingRow,
        "status" | "attempts" | "claimed_at" | "items" | "extras" | "notes" | "created_at"
      >;
      agent_mandates: Table<AgentMandateRow, "id" | "payees" | "auto_perps" | "live_perps" | "created_at" | "updated_at" | "revoked_at">;
      agent_intents: Table<AgentIntentRow, "id" | "reasons" | "created_at">;
      rails_ledger: Table<RailsLedgerRow, "id" | "body" | "created_at">;
      payment_requests: Table<PaymentRequestRow, "id" | "status" | "created_at">;
      ai_funds: Table<
        AiFundRow,
        | "id"
        | "key_id"
        | "status"
        | "allow_shorts"
        | "hwm_npu"
        | "day_start_npu"
        | "day_start_on"
        | "last_nav"
        | "last_npu"
        | "marked_at"
        | "halt_reason"
        | "predecessor_id"
        | "closed_reason"
        | "final_report"
        | "manager_seen_at"
        | "created_at"
        | "updated_at"
        | "closed_at"
      >;
      ai_fund_flows: Table<AiFundFlowRow, "id" | "created_at">;
      strategy_designs: Table<StrategyDesignRow, "id" | "result" | "created_at" | "updated_at">;
      market_reports: Table<MarketReportRow, "id" | "reply" | "created_at" | "replied_at">;
      insider_wallets: Table<InsiderWalletRow, "reason" | "first_trade_at" | "notional_usd" | "window_open" | "finding" | "detected_at" | "updated_at">;
      insider_watches: Table<InsiderWatchRow, "created_at" | "updated_at">;
      insider_scans: Table<InsiderScanRow, "leaderboard_rows" | "candidates" | "checked" | "flagged" | "error">;
      ai_fund_marks: Table<AiFundMarkRow, "gross_usd" | "positions">;
      ai_fund_notes: Table<AiFundNoteRow, "id" | "key_id" | "position_id" | "created_at">;
      scout_sources: Table<ScoutSourceRow, "attention" | "claims" | "dropped" | "read_at">;
      scout_reads: Table<ScoutReadRow, "id" | "created_at">;
      scout_rules: Table<ScoutRuleRow, "id" | "coins" | "mode" | "status" | "created_at" | "updated_at">;
      scout_fires: Table<ScoutFireRow, "id" | "reason" | "created_at">;
      poly_baskets: Table<PolyBasketRow, "id" | "created_at">;
      poly_basket_legs: Table<PolyBasketLegRow, "id" | "created_at">;
      exit_watch_snapshots: Table<ExitWatchSnapshotRow, "id" | "chain" | "native" | "created_at">;
      exit_watch_rules: Table<
        ExitWatchRuleRow,
        | "id"
        | "chain"
        | "native"
        | "symbol"
        | "verified"
        | "status"
        | "state"
        | "armed"
        | "shortfall_bps"
        | "valid_at"
        | "evidence"
        | "checked_at"
        | "outcome"
        | "outcome_detail"
        | "balance"
        | "balance_short"
        | "balance_at"
        | "next_due_at"
        | "revision"
        | "crossings"
        | "created_at"
        | "updated_at"
      >;
      exit_watch_notices: Table<
        ExitWatchNoticeRow,
        "id" | "chain" | "native" | "symbol" | "verified" | "shortfall_bps" | "previous_shortfall_bps" | "previous_valid_at" | "created_at" | "delivered_at" | "channels"
      >;
      exit_watch_selections: Table<ExitWatchSelectionRow, "id" | "chain" | "native" | "verified" | "created_at">;
      exit_watch_orders: Table<ExitWatchOrderRow, "id" | "route_labels" | "status" | "created_at">;
      exit_watch_receipts: Table<ExitWatchReceiptRow, "id" | "movements" | "created_at">;
    };
    Views: Record<never, never>;
    Functions: {
      /** Atomic check-and-increment. See the migration for why it is one statement. */
      claim_agent_run: {
        Args: { p_user_id: string; p_limit: number };
        Returns: { allowed: boolean; runs: number }[];
      };
      /** One call against an agent key's daily cap (0022). */
      claim_agent_key_call: {
        Args: { p_key_id: string; p_limit: number };
        Returns: { allowed: boolean; calls: number }[];
      };
      /** Joins a league under its row lock (0036). */
      arena_league_join: {
        Args: { p_league: string; p_user: string; p_capacity: number };
        Returns: "joined" | "member" | "closed" | "full" | "missing";
      };
      /** Deals the draft slots in the order given and starts the clock (0036). */
      arena_league_start: {
        Args: { p_league: string; p_owner: string; p_order: string[]; p_at: string };
        Returns: "ok" | "not_owner" | "started" | "changed" | "missing";
      };
      /** A pick and its roster slot together; the slot's id, or null when it was not made (0036). */
      arena_league_pick: {
        Args: { p_league: string; p_pick: number; p_user: string; p_market: string; p_auto: boolean; p_at: string };
        Returns: string | null;
      };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
}
