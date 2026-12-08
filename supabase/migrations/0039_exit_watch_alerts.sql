-- ---------------------------------------------------------------------------
-- 0039 — Exit Watch alerts: "watch this size". A person picks one holding,
-- one exact input amount in base units and the most they would give up to
-- sell it (basis points under CoinGecko's price), and Elyra re-quotes that
-- one size on the five-minute tick and tells them when it crosses their
-- limit. Nothing here trades: a rule only ever produces a notice.
--
-- exit_watch_rules — one row per watched size.
--   * `owner` is the session's own Solana wallet when the rule was made; its
--     balance is the holding. A different session wallet cannot change it.
--   * `amount` is base units as text: PostgREST serialises numeric as a JSON
--     number, which would round a large amount before the server saw it.
--   * `state`, `armed`, `shortfall_bps`, `valid_at` and `evidence` are the
--     previous VALID reading: a fresh CoinGecko price and a fresh Jupiter
--     quote (or Jupiter's definite "no route"). A stale or failed read is
--     recorded only in `checked_at`, `outcome` and `outcome_detail`; it never
--     touches the valid state, so the next good reading is compared with the
--     last good one.
--   * A notice fires on a crossing between two valid readings: `within`, then
--     `over` (or `no_route`), while `armed`. Firing disarms the rule; it
--     re-arms on a valid reading back at or under 90% of the limit
--     (lib/exitWatch/watch.ts, `decideWatch`), so a size sitting on the line
--     does not alert at every check.
--   * `balance`, `balance_short` and `balance_at` are the wallet's last read
--     of what one swap can spend. Below `amount`, the rule is short: it is
--     not quoted, and the page offers to watch what the wallet now holds.
--   * `revision` is bumped by every write, the person's and the scheduler's.
--     The scheduler claims a due rule by compare-and-set on it (and pushes
--     `next_due_at` forward in the same update), and writes its reading only
--     if the revision is still the one it claimed — so two parallel ticks
--     evaluate a rule once, and a pause or an edit made mid-evaluation wins.
--   * `crossings` counts notices. A crossing takes the next number.
--
-- exit_watch_notices — one row per crossing, unique on (rule_id, crossing),
-- so a repeated or parallel job cannot write the same notice twice. It keeps
-- the evidence the decision was made on (the reading, its sources and their
-- times), the route that opens the position on the website, and which
-- channels it went to. The website's bell reads these rows; Telegram, the
-- app's inbox and push are sent from the same claimed row.
--
-- Also: the app inbox accepts the new kind 'exit_watch', and notification
-- preferences gain `exit_watch_alerts` — off by default like every other
-- flag. It decides Telegram and push. The bell, and the app's inbox, always
-- get a crossing the person asked to watch for (as with price alerts).
--
-- Same lockdown as the rest of the schema: RLS on with no policies, the
-- service-role client the only reader and writer, every query filtered by
-- user_id. Additive; safe to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.exit_watch_rules (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.profiles(id) on delete cascade,
  chain              text not null default 'solana' check (chain in ('solana')),
  -- The wallet whose holding this is: the session's own when the rule was
  -- made, never a request's. Its balance is what the scheduler reads.
  owner              text not null check (owner ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  -- The mint quoted: native SOL is quoted as wrapped SOL's mint, with `native`.
  mint               text not null check (mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  native             boolean not null default false,
  -- A symbol only from a verified list; an unverified token is named by address.
  symbol             text check (symbol is null or length(symbol) between 1 and 24),
  verified           boolean not null default false,
  input_decimals     smallint not null check (input_decimals between 0 and 18),
  output_mint        text not null check (output_mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  output_decimals    smallint not null check (output_decimals between 0 and 18),
  amount             text not null check (amount ~ '^[1-9][0-9]{0,38}$'),
  max_shortfall_bps  integer not null check (max_shortfall_bps between 1 and 5000),
  status             text not null default 'active' check (status in ('active', 'paused')),

  -- The previous valid reading.
  state              text not null default 'pending' check (state in ('pending', 'within', 'over', 'no_route')),
  armed              boolean not null default true,
  shortfall_bps      text check (shortfall_bps is null or shortfall_bps ~ '^-?[0-9]+(\.[0-9]+)?$'),
  valid_at           timestamptz,
  evidence           jsonb,

  -- The last attempt, valid or not.
  checked_at         timestamptz,
  outcome            text check (outcome is null or outcome in (
                       'valid', 'stale_reference', 'no_reference', 'reference_error',
                       'rate_limited', 'quote_error', 'stale_quote', 'below_minimum',
                       'balance_short', 'balance_unknown')),
  outcome_detail     text check (outcome_detail is null or length(outcome_detail) <= 300),

  -- The wallet, as last read.
  balance            text check (balance is null or balance ~ '^[0-9]{1,40}$'),
  balance_short      boolean not null default false,
  balance_at         timestamptz,

  -- Scheduling and claims.
  next_due_at        timestamptz not null default now(),
  revision           integer not null default 0,
  crossings          integer not null default 0 check (crossings >= 0),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint exit_watch_rules_once unique (user_id, chain, mint, output_mint, amount)
);

-- The scheduler reads active rules that are due, soonest first.
create index if not exists exit_watch_rules_due_idx
  on public.exit_watch_rules(next_due_at) where status = 'active';

create index if not exists exit_watch_rules_user_idx
  on public.exit_watch_rules(user_id, created_at desc);

alter table public.exit_watch_rules enable row level security;

create table if not exists public.exit_watch_notices (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null references public.profiles(id) on delete cascade,
  -- Kept when the rule is removed: the notice was sent, and stays traceable.
  rule_id                 uuid references public.exit_watch_rules(id) on delete set null,
  crossing                integer not null check (crossing > 0),
  chain                   text not null default 'solana' check (chain in ('solana')),
  mint                    text not null check (mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  native                  boolean not null default false,
  symbol                  text check (symbol is null or length(symbol) between 1 and 24),
  verified                boolean not null default false,
  input_decimals          smallint not null check (input_decimals between 0 and 18),
  output_decimals         smallint not null check (output_decimals between 0 and 18),
  amount                  text not null check (amount ~ '^[1-9][0-9]{0,38}$'),
  max_shortfall_bps       integer not null check (max_shortfall_bps between 1 and 5000),
  state                   text not null check (state in ('over', 'no_route')),
  shortfall_bps           text check (shortfall_bps is null or shortfall_bps ~ '^-?[0-9]+(\.[0-9]+)?$'),
  previous_shortfall_bps  text check (previous_shortfall_bps is null or previous_shortfall_bps ~ '^-?[0-9]+(\.[0-9]+)?$'),
  previous_valid_at       timestamptz,
  evidence                jsonb not null,
  route                   text not null check (route like '/exit-watch?%'),
  observed_at             timestamptz not null,
  created_at              timestamptz not null default now(),
  delivered_at            timestamptz,
  channels                jsonb,
  constraint exit_watch_notices_once unique (rule_id, crossing)
);

create index if not exists exit_watch_notices_user_idx
  on public.exit_watch_notices(user_id, created_at desc);

alter table public.exit_watch_notices enable row level security;

-- The app's inbox takes the new kind.
alter table public.notifications
  drop constraint if exists notifications_kind_check;

alter table public.notifications
  add constraint notifications_kind_check
  check (kind in (
    'price_alert',
    'liquidation',
    'large_move',
    'prediction_move',
    'prediction_order',
    'prediction_resolution',
    'prediction_signal',
    'daily_summary',
    'system',
    'exit_watch'));

-- Telegram and push for Exit Watch alerts, off until the person turns them on.
alter table public.telegram_notification_preferences
  add column if not exists exit_watch_alerts boolean not null default false;
