-- ---------------------------------------------------------------------------
-- Everything a fresh Elyra database needs, in order, in one paste.
--
-- GENERATED. Assembled from the files listed below; edit those, not this.
-- Regenerate with:  npm run supabase:bundle
--
-- Every statement is idempotent, so pasting this twice changes nothing and
-- pasting it over a partially-migrated database fills in what is missing.
--
-- 0003_repair.sql is deliberately NOT here: it repairs databases created from
-- an older 0001, and 0001 already carries those `alter table ... if not
-- exists` statements itself. Running it against a fresh database is a no-op.
-- ---------------------------------------------------------------------------

-- ======================= 0001_init.sql =======================
-- ---------------------------------------------------------------------------
-- Elyra — initial schema.
--
-- Apply with `supabase db push`, or paste into the SQL editor.
--
-- A note on authentication, because it changes what protects these rows.
--
-- Identity is Privy, not Supabase Auth. Supabase is the database and nothing
-- else, so `auth.users` is never populated and `auth.uid()` is always null.
-- That makes RLS policies keyed on `auth.uid()` worthless here — they would
-- match no row and read as protection that is not there.
--
-- What protects rows instead: every query runs server-side under the service
-- role and filters by `user_id` explicitly. RLS is still enabled on every
-- table below, with zero policies and all grants revoked from `anon` and
-- `authenticated`, so a leaked anon key reads nothing. It is the backstop,
-- not the mechanism.
--
-- If Privy is later wired as a Supabase third-party JWT issuer, the policies
-- at the bottom of this file become live with one edit each: `auth.jwt() ->>
-- 'sub'` carries the Privy DID, which joins to `profiles.privy_did`.
-- ---------------------------------------------------------------------------

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Identity
-- ---------------------------------------------------------------------------

-- Keyed by a generated uuid rather than `auth.users(id)`: the spec assumed
-- Supabase Auth, and Privy issues its own DID (`did:privy:...`) instead. The
-- DID is the join key from a verified access token to a row here.
-- Two address columns, because they are used for different things and a user
-- may have either or both. `wallet_address` is the EVM address, and exists
-- specifically because Hyperliquid's portfolio endpoint is keyed by one.
-- `solana_address` is this app's native chain and what the UI displays.
create table if not exists public.profiles (
  id             uuid primary key default gen_random_uuid(),
  privy_did      text not null unique,
  wallet_address text,
  solana_address text,
  display_name   text,
  created_at     timestamptz not null default now()
);

-- `create table if not exists` does nothing to a table that already exists,
-- so a column added to this file after someone has already run it would never
-- reach their database. These make the file idempotent in the way that
-- actually matters: safe to re-run, and re-running repairs an older schema.
alter table public.profiles add column if not exists solana_address text;
alter table public.profiles add column if not exists wallet_address text;
alter table public.profiles add column if not exists display_name   text;

-- Read-only exchange credentials.
--
-- The three `*_enc` columns hold AES-256-GCM ciphertext produced by
-- lib/crypto/credentials.ts, keyed by CREDENTIALS_ENC_KEY. Plaintext never
-- reaches this table and never leaves the server. `key_last_four` exists so
-- the UI can identify a connection without the ciphertext being decrypted.
--
-- Hyperliquid is the exception: its portfolio endpoint is public and keyed by
-- wallet address, so it stores an address and no secret at all.
create table if not exists public.exchange_accounts (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles(id) on delete cascade,
  exchange       text not null check (exchange in ('binance', 'okx', 'hyperliquid')),
  label          text,
  api_key_enc    text,
  api_secret_enc text,
  passphrase_enc text,          -- OKX only; null elsewhere
  wallet_address text,          -- Hyperliquid only; null elsewhere
  key_last_four  text,
  created_at     timestamptz not null default now(),

  -- Either it is a signed-API connection with a key pair, or it is an
  -- address-only connection. Never neither.
  constraint exchange_accounts_credential_present check (
    (api_key_enc is not null and api_secret_enc is not null)
    or wallet_address is not null
  ),
  -- OKX signs with a passphrase in addition to the key pair.
  constraint exchange_accounts_okx_passphrase check (
    exchange <> 'okx' or passphrase_enc is not null
  )
);

create unique index if not exists exchange_accounts_user_exchange_key
  on public.exchange_accounts(user_id, exchange);

-- Exchanges have no watchlist concept, so this is ours.
create table if not exists public.watchlist (
  user_id  uuid not null references public.profiles(id) on delete cascade,
  symbol   text not null,
  added_at timestamptz not null default now(),
  primary key (user_id, symbol)
);

-- ---------------------------------------------------------------------------
-- Telegram
-- ---------------------------------------------------------------------------

create table if not exists public.telegram_links (
  id                uuid   primary key default gen_random_uuid(),
  user_id           uuid   not null references public.profiles(id) on delete cascade,
  telegram_user_id  bigint not null unique,
  telegram_chat_id  bigint not null,
  telegram_username text,
  linked_at         timestamptz not null default now()
);

create unique index if not exists telegram_links_user_id_key
  on public.telegram_links(user_id);

create table if not exists public.telegram_link_codes (
  code        text primary key,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  expires_at  timestamptz not null,
  consumed_at timestamptz
);

create index if not exists telegram_link_codes_user_idx
  on public.telegram_link_codes(user_id, expires_at desc);

-- Webhook idempotency. Insert-then-ignore-conflict before any processing:
-- Telegram retries anything that is not a fast 2xx, and each retry would
-- otherwise be a duplicate paid model run.
create table if not exists public.telegram_updates (
  update_id   bigint primary key,
  received_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Conversations
-- ---------------------------------------------------------------------------

create table if not exists public.conversations (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id) on delete cascade,
  surface          text not null check (surface in ('web', 'telegram')),
  telegram_chat_id bigint,
  title            text,
  created_at       timestamptz not null default now(),
  last_message_at  timestamptz not null default now()
);

create index if not exists conversations_user_surface_idx
  on public.conversations(user_id, surface, last_message_at desc);

create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,
  role            text not null check (role in ('user', 'assistant', 'tool')),
  content         text,
  tool_calls      jsonb,
  tool_results    jsonb,
  provider        text,
  model           text,
  input_tokens    int,
  output_tokens   int,
  latency_ms      int,
  created_at      timestamptz not null default now()
);

create index if not exists messages_conversation_idx
  on public.messages(conversation_id, created_at);

-- One row per run, whether it succeeded or not. `fell_back` and
-- `fallback_reason` are what make the Anthropic failure rate observable.
create table if not exists public.agent_runs (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid references public.profiles(id) on delete set null,
  conversation_id  uuid references public.conversations(id) on delete cascade,
  surface          text not null,
  primary_provider text,
  final_provider   text,
  fell_back        boolean not null default false,
  fallback_reason  text,
  tool_iterations  int,
  total_latency_ms int,
  error            text,
  created_at       timestamptz not null default now()
);

create index if not exists agent_runs_user_idx
  on public.agent_runs(user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Market cache and usage
-- ---------------------------------------------------------------------------

-- The fallback cache, used when UPSTASH_REDIS_REST_URL is unset.
create table if not exists public.market_cache (
  cache_key  text primary key,
  payload    jsonb not null,
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists market_cache_expires_idx
  on public.market_cache(expires_at);

create table if not exists public.usage_counters (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day     date not null,
  runs    int  not null default 0,
  primary key (user_id, day)
);

-- Check and increment in one statement.
--
-- Read-then-write from the application would let two concurrent runs both see
-- `runs = limit - 1` and both proceed. The conditional ON CONFLICT below makes
-- the cap hold under concurrency: when the row is already at the limit the
-- update matches nothing, no row is returned, and the caller is refused.
create or replace function public.claim_agent_run(p_user_id uuid, p_limit int)
returns table (allowed boolean, runs int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day  date := (now() at time zone 'utc')::date;
  v_runs int;
begin
  insert into public.usage_counters as u (user_id, day, runs)
  values (p_user_id, v_day, 1)
  on conflict (user_id, day) do update
     set runs = u.runs + 1
   where u.runs < p_limit
  returning u.runs into v_runs;

  if v_runs is not null then
    return query select true, v_runs;
    return;
  end if;

  -- The row existed and the WHERE blocked the update: already at the cap.
  select u.runs into v_runs
    from public.usage_counters u
   where u.user_id = p_user_id and u.day = v_day;

  return query select false, coalesce(v_runs, 0);
end;
$$;

-- ---------------------------------------------------------------------------
-- Lockdown
--
-- RLS on with no policies is a default deny for every role except the service
-- role, which bypasses it. Combined with the revokes below, an exposed anon
-- key reads nothing from this schema.
-- ---------------------------------------------------------------------------

alter table public.profiles            enable row level security;
alter table public.exchange_accounts   enable row level security;
alter table public.watchlist           enable row level security;
alter table public.telegram_links      enable row level security;
alter table public.telegram_link_codes enable row level security;
alter table public.telegram_updates    enable row level security;
alter table public.conversations       enable row level security;
alter table public.messages            enable row level security;
alter table public.agent_runs          enable row level security;
alter table public.market_cache        enable row level security;
alter table public.usage_counters      enable row level security;

revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;

-- Credentials are never readable by anything but the service role, even if a
-- future policy is added carelessly to the rest of the schema.
revoke all on public.exchange_accounts from anon, authenticated;

-- ---------------------------------------------------------------------------
-- If Privy is later wired as a Supabase third-party JWT issuer
--
-- Supabase would then populate `auth.jwt()` from the Privy access token, whose
-- `sub` claim is the Privy DID. Uncommenting these makes direct client reads
-- safe; they are inert until that is configured, which is why they are not
-- active now — an inactive policy that looks active is worse than none.
--
-- create or replace function public.current_profile_id() returns uuid
--   language sql stable as $$
--     select id from public.profiles where privy_did = auth.jwt() ->> 'sub'
--   $$;
--
-- create policy profiles_self on public.profiles
--   for select to authenticated using (privy_did = auth.jwt() ->> 'sub');
-- create policy conversations_self on public.conversations
--   for select to authenticated using (user_id = public.current_profile_id());
-- create policy messages_self on public.messages
--   for select to authenticated using (user_id = public.current_profile_id());
-- create policy watchlist_self on public.watchlist
--   for all to authenticated using (user_id = public.current_profile_id());
-- create policy usage_counters_self on public.usage_counters
--   for select to authenticated using (user_id = public.current_profile_id());
-- ---------------------------------------------------------------------------

-- ==================== 0002_smart_money.sql ====================
-- ---------------------------------------------------------------------------
-- Smart-money findings.
--
-- Deliberately self-contained: no foreign keys and no dependency on the rest
-- of the elyra-signals schema, so it can be applied to a database that only
-- has the dashboard's own tables. One statement to run, and nothing else has
-- to exist first.
--
-- A finding is NOT a signal. It has no entry, target or stop, because those
-- need price history and filings do not contain any. The columns below are
-- shaped so that no amount of later convenience can quietly add them: there
-- is nowhere to put one.
-- ---------------------------------------------------------------------------

create table if not exists public.smart_money_findings (
  -- Deterministic: ticker plus the date of the newest evidence. A rescan that
  -- sees the same filings overwrites rather than duplicating.
  id             text primary key,

  ticker         text not null,
  cik            text not null,
  company        text not null,
  logo           text,

  kind           text not null check (kind in (
                   'institutional_flow','earnings_quality',
                   'business_performance','disclosure_risk')),
  direction      text not null check (direction in ('bullish','bearish')),
  score          numeric(6,2) not null check (score between -100 and 100),
  confidence     numeric(4,3) not null check (confidence between 0 and 1),

  headline       text not null,
  -- Full Edge[] and FilingRef[], kept whole so a card can show provenance and
  -- an audit can reconstruct the finding without re-running the scan.
  edges          jsonb not null,
  filings        jsonb not null,

  -- When the newest piece of evidence became publicly knowable. This is an
  -- acceptance timestamp, never a filing date.
  observed_at    timestamptz not null,
  computed_at    timestamptz not null,
  disclaimer     text not null,

  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  -- Evidence cannot be knowable after it was computed.
  constraint smart_money_time_sane check (observed_at <= computed_at)
);

create index if not exists smart_money_feed_idx
  on public.smart_money_findings (observed_at desc, score desc);
create index if not exists smart_money_ticker_idx
  on public.smart_money_findings (ticker, observed_at desc);
create index if not exists smart_money_kind_idx
  on public.smart_money_findings (kind, observed_at desc);

-- Read-only to the browser; only the service role writes. The dashboard
-- reads through its own server route, so anon never needs direct access.
alter table public.smart_money_findings enable row level security;

drop policy if exists smart_money_read on public.smart_money_findings;
create policy smart_money_read
  on public.smart_money_findings
  for select
  using (true);

-- ================ 0004_portfolio_snapshots.sql ================
-- ---------------------------------------------------------------------------
-- Portfolio value over time.
--
-- One row per user per five-minute bucket, written on read by
-- lib/portfolio/history.ts. This is what turns the performance chart from a
-- reconstruction into real history: what the portfolio was actually worth at
-- a past moment, including assets since sold and capital since added.
--
-- Deliberately narrow. It records what the portfolio was WORTH, not what it
-- held — a position-level history is a far larger table and answers a
-- question the chart does not ask. When cost-basis and deposit tracking land,
-- they belong in their own table beside this one rather than as columns here.
--
-- Safe to run against a database that already has it.
-- ---------------------------------------------------------------------------

create table if not exists public.portfolio_snapshots (
  user_id         uuid        not null references public.profiles(id) on delete cascade,
  -- Floored to the bucket by the writer, so concurrent polls in the same
  -- window collide on this key and the first one wins instead of writing
  -- near-duplicate rows seconds apart.
  at              timestamptz not null,
  total_value_usd numeric(20, 2) not null,

  primary key (user_id, at)
);

-- Every read is "this user, newest first, since T".
create index if not exists portfolio_snapshots_user_at_idx
  on public.portfolio_snapshots (user_id, at desc);

-- Same lockdown as the rest of the schema: RLS on with no policies is a
-- default deny for every role except the service role, which bypasses it.
-- Authentication is Privy, so auth.uid() is null and a policy keyed on it
-- would match nothing. Row scoping is the caller's job, in the query.
alter table public.portfolio_snapshots enable row level security;

revoke all on public.portfolio_snapshots from anon, authenticated;

-- =================== 0005_personalized.sql ===================
-- ---------------------------------------------------------------------------
-- Personalized — durable memory and its own conversation store.
--
-- Two tables, kept apart on purpose.
--
-- `personalized_memories` holds STANDING INSTRUCTIONS: "never let one asset
-- exceed 25%". These outlive any conversation and are re-read on every turn.
-- Conflating them with chat history is why assistants forget a limit stated
-- four sessions ago — the limit scrolls out of the context window along with
-- the small talk around it.
--
-- `personalized_conversations` / `personalized_messages` hold what was said.
-- Separate from the existing `conversations` / `messages` pair, which belong
-- to the agent surface shared with Telegram: that table's `surface` check
-- constraint admits only 'web' and 'telegram', and widening it would couple
-- two products that have different retention, different context assembly and
-- different failure modes.
--
-- Same lockdown as the rest of the schema: authentication is Privy, so
-- auth.uid() is null and a policy keyed on it matches nothing. RLS on with no
-- policies is a default deny for every role except the service role, and row
-- scoping is the caller's job in the query.
--
-- Safe to run against a database that already has these.
-- ---------------------------------------------------------------------------

create table if not exists public.personalized_memories (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,

  -- What kind of standing instruction this is.
  type         text not null check (type in (
                 'concentration_limit','stablecoin_buffer','preferred_venue',
                 'leverage_limit','watch_symbol','note')),

  -- Stable identity within a type, so re-saying a preference updates rather
  -- than accumulates. The symbol for a watch; the type itself for singletons.
  key          text not null,

  value        jsonb not null,

  -- 1 for anything the user said outright. Lower only for inferred memories,
  -- which must never be written from a single observation.
  confidence   numeric(4,3) not null default 1 check (confidence between 0 and 1),
  source       text not null default 'explicit' check (source in ('explicit','inferred')),

  -- Already written for display, so the rail never has to re-derive prose
  -- from a jsonb value.
  label        text not null,

  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  confirmed_at timestamptz
);

-- One memory per (user, type, key): saying "max 25%" twice updates the row.
create unique index if not exists personalized_memories_key_idx
  on public.personalized_memories (user_id, type, key);

create index if not exists personalized_memories_user_idx
  on public.personalized_memories (user_id, updated_at desc);

-- ---------------------------------------------------------------------------

create table if not exists public.personalized_conversations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  title      text not null default 'New conversation',
  -- A rolling summary of everything older than the recent window, so a long
  -- conversation does not have to be replayed in full on every turn.
  summary    text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists personalized_conversations_user_idx
  on public.personalized_conversations (user_id, updated_at desc);

create table if not exists public.personalized_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null
                    references public.personalized_conversations(id) on delete cascade,
  -- Denormalised so every read can filter by user without a join. The join
  -- would be correct; this makes a missing filter impossible to write.
  user_id         uuid not null references public.profiles(id) on delete cascade,

  role            text not null check (role in ('user','assistant')),
  content         text not null,

  -- The validated PersonalizedAnswer for an assistant turn: insights,
  -- metrics, suggested prompts. Null for a user turn.
  structured      jsonb,

  -- Which provider produced it and what it cost, for the run log. Never
  -- contains reasoning, only metadata.
  provider        text,
  model           text,
  latency_ms      int,
  input_tokens    int,
  output_tokens   int,

  created_at      timestamptz not null default now()
);

create index if not exists personalized_messages_conversation_idx
  on public.personalized_messages (conversation_id, created_at);

create index if not exists personalized_messages_user_idx
  on public.personalized_messages (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Lockdown
-- ---------------------------------------------------------------------------

alter table public.personalized_memories      enable row level security;
alter table public.personalized_conversations enable row level security;
alter table public.personalized_messages      enable row level security;

revoke all on public.personalized_memories      from anon, authenticated;
revoke all on public.personalized_conversations from anon, authenticated;
revoke all on public.personalized_messages      from anon, authenticated;

-- ===================== 0006_referrals.sql =====================
-- ---------------------------------------------------------------------------
-- Referrals, points and activation pools.
--
-- Three new tables plus one column on `profiles`. Elyra had no points system,
-- no referral system and no invite codes before this, so nothing here is
-- replacing an existing mechanism.
--
-- The design rule running through all of it: EVERY reward is a row, and every
-- row carries the key that makes issuing it twice impossible. A referral
-- programme is paid out in something people want, so "we retried the webhook
-- and paid them again" has to be structurally unavailable rather than merely
-- unlikely.
--
-- Same lockdown as the rest of the schema. Authentication is Privy, so
-- auth.uid() is null and a policy keyed on it matches nothing; RLS on with no
-- policies is a default deny for every role except the service role, and row
-- scoping is the caller's job in the query.
--
-- Safe to run twice.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. The code lives on the profile
-- ---------------------------------------------------------------------------

alter table public.profiles add column if not exists referral_code text;

-- Unique where present. A partial index rather than a plain unique constraint
-- so existing rows without a code do not all collide on null.
create unique index if not exists profiles_referral_code_idx
  on public.profiles (referral_code)
  where referral_code is not null;

-- ---------------------------------------------------------------------------
-- 2. Points ledger — append-only
--
-- The balance is a SUM over this table, never a column someone increments.
-- A mutable total can drift from its own history and there is then no way to
-- tell which of the two is wrong; a ledger cannot, because the history is the
-- balance.
-- ---------------------------------------------------------------------------

create table if not exists public.points_ledger (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,

  event_type text not null check (event_type in (
               'REFERRAL_ACTIVATED','REFERRAL_POOL_BONUS')),

  -- Signed, so a future correction is a negative row rather than a delete.
  -- The audit trail has to stay append-only to be worth having.
  points     int not null,

  -- THE idempotency key. 'referral_activation:{referredUserId}' and
  -- 'referral_pool:{referrerUserId}:{poolNumber}'. Unique across the table,
  -- so a replayed webhook or a double-clicked retry inserts nothing and the
  -- caller learns it was already paid.
  source_id  text not null,

  metadata   jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create unique index if not exists points_ledger_source_idx
  on public.points_ledger (source_id);

create index if not exists points_ledger_user_idx
  on public.points_ledger (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 3. Referrals
--
-- One row per referred account, created when attribution binds at sign-up.
-- ---------------------------------------------------------------------------

create table if not exists public.referrals (
  id                uuid primary key default gen_random_uuid(),

  referrer_user_id  uuid not null references public.profiles(id) on delete cascade,
  -- The unique constraint below is the "0 or 1 referrer per user" rule, held
  -- by the database rather than by whichever code path happens to run first.
  -- Two concurrent sign-up requests cannot both win.
  referred_user_id  uuid not null unique references public.profiles(id) on delete cascade,

  -- The code as it was actually used, kept even if the referrer's code is
  -- ever changed by support — the attribution should still say what happened.
  referral_code     text not null,

  status            text not null default 'pending'
                      check (status in ('pending','activated','not_eligible')),

  attributed_at     timestamptz not null default now(),
  signed_up_at      timestamptz not null default now(),
  activated_at      timestamptz,
  rewarded_at       timestamptz,

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  -- Self-referral, refused by the database as well as by the application.
  -- Application checks are correct and also skippable; this one is not.
  constraint referrals_no_self check (referrer_user_id <> referred_user_id)
);

create index if not exists referrals_referrer_idx
  on public.referrals (referrer_user_id, created_at desc);

create index if not exists referrals_status_idx
  on public.referrals (referrer_user_id, status);

-- ---------------------------------------------------------------------------
-- 4. Activation pools
--
-- An explicit row per completed pool rather than deriving completion from a
-- count. Deriving would work until the target is ever changed, at which point
-- every historical pool silently re-computes against the new number and the
-- bonus history stops matching what was actually paid. The row records the
-- target that applied when it completed.
-- ---------------------------------------------------------------------------

create table if not exists public.referral_pools (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,

  -- 1, 2, 3 … Unique per user, which is what stops one pool paying twice.
  pool_number     int not null check (pool_number > 0),

  -- The target in force when this pool completed, not today's.
  target          int not null check (target > 0),

  bonus_points    int not null default 0,
  -- The ledger row that paid it, so a bonus can always be traced to money.
  bonus_ledger_id uuid references public.points_ledger(id) on delete set null,

  completed_at    timestamptz not null default now(),
  created_at      timestamptz not null default now()
);

create unique index if not exists referral_pools_user_number_idx
  on public.referral_pools (user_id, pool_number);

create index if not exists referral_pools_user_idx
  on public.referral_pools (user_id, completed_at desc);

-- ---------------------------------------------------------------------------
-- Lockdown
-- ---------------------------------------------------------------------------

alter table public.points_ledger   enable row level security;
alter table public.referrals       enable row level security;
alter table public.referral_pools  enable row level security;

revoke all on public.points_ledger  from anon, authenticated;
revoke all on public.referrals      from anon, authenticated;
revoke all on public.referral_pools from anon, authenticated;

-- ================ 0007_telegram_capital_os.sql ================
-- ---------------------------------------------------------------------------
-- Telegram Capital OS — prepared actions and notification preferences.
--
-- ── Why prepared actions are a TABLE and not a callback payload ──────────
--
-- Telegram gives an inline button 64 bytes of `callback_data` and hands it
-- back verbatim when someone taps it. The tempting design is to pack the
-- action into those bytes — "swap:SOL:USDC:21.25" — and act on what comes
-- back. That is wrong in two separate ways.
--
-- It is UNAUTHENTICATED INPUT. callback_data returns through the same webhook
-- as everything else, and while Telegram vouches for `from.id`, it does not
-- vouch that the payload was one Elyra actually issued. An attacker who can
-- reach the webhook with a valid secret can name any amount.
--
-- It is STALE. A swap prepared against a $100 SOL price and tapped twenty
-- minutes later is a different trade. The amounts have to be re-derived from
-- a live snapshot at confirmation time, which means the server has to know
-- what was proposed — not just what the button said.
--
-- So the button carries an OPAQUE ID and nothing else. Everything that
-- decides what happens lives in this row, written by the server, scoped to a
-- user, and expiring on its own.
--
-- ── What this table is not ──────────────────────────────────────────────
--
-- It is not an execution queue. Nothing in this repository can sign a
-- transaction: there is no signing path anywhere in it. A row here reaching
-- `confirmed` means a human pressed confirm in a surface that can verify who
-- they are — never that a transaction was sent. A Telegram tap moves a row to
-- `acknowledged` at most.
--
-- Same lockdown as the rest of the schema: Privy authentication means
-- auth.uid() is null, so RLS is enabled with no policies — a default deny for
-- every role but the service role — and row scoping is the query's job.
--
-- Safe to run against a database that already has these.
-- ---------------------------------------------------------------------------

create table if not exists public.prepared_actions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,

  -- The opaque handle a Telegram button carries. Random, not derived from
  -- the contents: a derived id is a guessable id, and guessing one would let
  -- a stranger's tap address someone else's action.
  token        text not null unique,

  kind         text not null check (kind in (
                 'swap','reduce_perp','close_perp','transfer','deposit','withdraw')),

  -- The full prepared preview, exactly as it was shown. Kept verbatim so the
  -- confirmation screen can show what was actually agreed to rather than a
  -- re-rendering that might differ.
  payload      jsonb not null,

  -- Where it was prepared. A preview shown in Telegram and one shown on the
  -- dashboard are the same record; this only says where it started.
  surface      text not null check (surface in ('web','telegram')),

  status       text not null default 'prepared'
                 check (status in ('prepared','acknowledged','confirmed','expired','cancelled')),

  -- Short by design. A financial preview goes stale in minutes, and an action
  -- that cannot be confirmed late cannot be replayed late either.
  expires_at   timestamptz not null,

  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists prepared_actions_user_idx
  on public.prepared_actions(user_id, created_at desc);

-- Expiry sweeps scan on this.
create index if not exists prepared_actions_expiry_idx
  on public.prepared_actions(expires_at)
  where status = 'prepared';

create table if not exists public.telegram_notification_preferences (
  user_id            uuid primary key references public.profiles(id) on delete cascade,

  -- Every channel defaults OFF. An unsolicited message containing someone's
  -- balance is a disclosure they did not ask for, and defaulting these on
  -- would make linking a chat an implicit consent to broadcast.
  price_alerts       boolean not null default false,
  liquidation_alerts boolean not null default false,
  large_moves        boolean not null default false,
  daily_summary      boolean not null default false,

  -- Local time of day for the digest, as minutes past midnight, with the IANA
  -- zone it is relative to. Stored apart so a user moving timezone keeps the
  -- hour they chose rather than being silently shifted.
  daily_summary_minute integer not null default 540
                         check (daily_summary_minute between 0 and 1439),
  timezone           text not null default 'UTC',

  -- Below this, a move is not worth a notification. Percent.
  move_threshold_pct numeric not null default 5
                       check (move_threshold_pct > 0),

  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- Sent notifications, so a restart or a retry does not send the same alert
-- twice. The unique key is the idempotency boundary: it is a constraint
-- rather than a check-then-insert, which races.
create table if not exists public.telegram_notifications_sent (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       text not null,
  -- Whatever makes this alert unique for this user: a symbol plus a bucketed
  -- timestamp, a position id plus a threshold. Built by the sender.
  dedupe_key text not null,
  sent_at    timestamptz not null default now(),
  unique (user_id, kind, dedupe_key)
);

create index if not exists telegram_notifications_sent_idx
  on public.telegram_notifications_sent(user_id, sent_at desc);

alter table public.prepared_actions                    enable row level security;
alter table public.telegram_notification_preferences   enable row level security;
alter table public.telegram_notifications_sent         enable row level security;

-- ---------------------------------------------------------------------------
-- Price alerts.
--
-- A level and a direction, per user per symbol. Deliberately NOT "notify me
-- when SOL is above 120" evaluated continuously — that fires every tick for
-- as long as the condition holds. `triggered_at` is stamped on the first
-- crossing and the row goes quiet until it is re-armed, so an alert is an
-- EVENT rather than a state.
--
-- `direction` is stored rather than inferred from the price at creation time.
-- Inferring it means an alert created while the market is moving can end up
-- meaning the opposite of what the user typed.
-- ---------------------------------------------------------------------------

create table if not exists public.price_alerts (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,

  symbol       text not null,
  direction    text not null check (direction in ('above', 'below')),
  target       numeric not null check (target > 0),

  -- The price when the alert was created. Kept so the notification can say
  -- "SOL crossed 120, up from 96 when you set this" — the context that makes
  -- the alert actionable rather than just true.
  created_price numeric,

  -- Null until it fires. Re-arming clears it.
  triggered_at timestamptz,
  triggered_price numeric,

  created_at   timestamptz not null default now(),

  -- One alert per user, symbol, direction and level. Re-sending the same
  -- command updates the row rather than stacking duplicates that all fire
  -- together.
  unique (user_id, symbol, direction, target)
);

-- The delivery worker scans this: armed alerts only, grouped by symbol.
create index if not exists price_alerts_armed_idx
  on public.price_alerts(symbol)
  where triggered_at is null;

create index if not exists price_alerts_user_idx
  on public.price_alerts(user_id, created_at desc);

alter table public.price_alerts enable row level security;

-- ================ 0008_prediction_markets.sql ================
-- ---------------------------------------------------------------------------
-- Prediction markets — account linkage and alert preferences.
--
-- ── Why a separate address column ───────────────────────────────────────
--
-- Polymarket positions are held by a PROXY WALLET, not by the EOA that
-- controls it. Polymarket deploys a contract wallet per user and trades from
-- that, so a user's Privy EVM address and their Polymarket address are
-- usually different strings. Querying the Data API with the EOA returns an
-- empty array — which is indistinguishable from "this person has no
-- positions" unless we know whether we asked about the right address at all.
--
-- That ambiguity is the entire reason this column exists. With it, an empty
-- result means "no positions". Without it, an empty result means nothing,
-- and reporting $0 prediction exposure would be a fabrication.
--
-- Nullable by design: market data is public and browsing needs no account.
--
-- Same lockdown as the rest of the schema: Privy means auth.uid() is null, so
-- RLS is on with no policies and row scoping is the query's job.
--
-- Safe to run against a database that already has these.
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists polymarket_address text;

-- Set when the address was confirmed to resolve against the Data API, so a
-- typo does not sit there forever looking like a connected account.
alter table public.profiles
  add column if not exists polymarket_verified_at timestamptz;

-- ---------------------------------------------------------------------------
-- Prediction alert preferences.
--
-- Added to the existing Telegram preference row rather than a new table:
-- these are the same product decision ("what may Elyra send me unprompted")
-- and splitting them would mean two reads and two failure modes for one
-- question. Every flag defaults OFF, like the others.
-- ---------------------------------------------------------------------------

alter table public.telegram_notification_preferences
  add column if not exists prediction_alerts boolean not null default false;

alter table public.telegram_notification_preferences
  add column if not exists prediction_order_updates boolean not null default false;

alter table public.telegram_notification_preferences
  add column if not exists prediction_resolution_alerts boolean not null default false;

-- In PERCENTAGE POINTS, not percent-of-percent. A market moving 54% -> 64% is
-- a 10-point move and a ~18.5% relative move; the first is what anyone means
-- when they say "tell me if it moves 10%", and conflating them makes the
-- alert fire roughly twice as often as asked.
alter table public.telegram_notification_preferences
  add column if not exists prediction_move_threshold_points numeric not null default 10
    check (prediction_move_threshold_points > 0);

-- ---------------------------------------------------------------------------
-- Probability snapshots, so a "moved 10 points today" alert has a baseline.
--
-- Without a stored previous value there is nothing to compare against, and an
-- alert on "current probability" alone can only ever fire on a level, never
-- on a change.
-- ---------------------------------------------------------------------------

create table if not exists public.prediction_probability_marks (
  -- The CLOB token id for one outcome of one market. Not the condition id:
  -- a multi-outcome market has one row per outcome.
  token_id     text primary key,
  market_id    text not null,
  title        text,
  probability  numeric not null check (probability >= 0 and probability <= 1),
  recorded_at  timestamptz not null default now()
);

create index if not exists prediction_probability_marks_recorded_idx
  on public.prediction_probability_marks(recorded_at desc);

alter table public.prediction_probability_marks enable row level security;

-- ===================== 0009_research.sql =====================
-- ---------------------------------------------------------------------------
-- Research reports.
--
-- ── One table, not a job queue ──────────────────────────────────────────
--
-- A row IS the job and, once finished, the report. Splitting them would mean
-- a two-phase write for every state change and a join for every read, to
-- model a lifecycle that is strictly linear: queued, running, done or failed.
--
-- `status` carries the lifecycle and `document` carries the result. A row
-- with status 'complete' and a null document is a bug, not a state.
--
-- ── Why the document is jsonb ───────────────────────────────────────────
--
-- The report is a typed tree of sections, metrics and sources that is
-- rendered to both HTML and PDF. Normalising it into tables would let the
-- database validate nothing useful — no constraint expresses "every metric
-- cites a source that exists" — while making the common read a five-way join.
-- The application verifies the structure before it is stored.
--
-- ── Ownership ───────────────────────────────────────────────────────────
--
-- Privy means auth.uid() is null, so RLS is on with no policies and every
-- query filters by user_id. A report contains a user's research; the download
-- path re-checks ownership rather than trusting an unguessable id.
--
-- Safe to run against a database that already has these.
-- ---------------------------------------------------------------------------

create table if not exists public.research_reports (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,

  -- What was asked for, as typed. Kept so a failed report can be retried and
  -- so history reads like the user's own words rather than a parsed summary.
  query       text not null,
  kind        text not null check (kind in ('earnings', '10-K', '10-Q', 'custom')),

  -- Resolved subject. Null until the entity step succeeds, which is why a
  -- failed report can still say what it was looking for.
  subject_name   text,
  subject_ticker text,
  subject_cik    text,
  period_label   text,

  status      text not null default 'queued'
                check (status in ('queued','resolving','collecting','analyzing','rendering','complete','failed')),

  -- Written for a person. Shown while the job runs and after it fails.
  status_detail text,

  -- 'verified' | 'verified_with_warnings' | 'incomplete'. Null until complete.
  quality     text check (quality in ('verified','verified_with_warnings','incomplete')),

  -- The full ResearchReportDocument. Null until the document is built.
  document    jsonb,

  -- Object-storage path of the rendered PDF. Null until rendering succeeds,
  -- so a non-null value means a file that exists.
  pdf_path    text,
  pdf_bytes   integer,

  -- Why it failed. Null on success.
  error       text,

  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists research_reports_user_idx
  on public.research_reports(user_id, created_at desc);

-- The worker scans this: anything still running.
create index if not exists research_reports_active_idx
  on public.research_reports(created_at)
  where status not in ('complete', 'failed');

alter table public.research_reports enable row level security;

-- ===================== 0010_backtests.sql =====================
-- ---------------------------------------------------------------------------
-- Backtest results.
--
-- ── One row per run, with the arrays inline ─────────────────────────────
--
-- A year of hourly bars produces a few hundred trades and ~8,700 equity
-- points. That is tens of kilobytes of JSON — small enough to live in the row
-- and far simpler than a side table plus object storage. The listing query
-- selects explicit columns rather than `*`, so browsing history never drags
-- the arrays across the wire.
--
-- ── Why the config is stored whole ──────────────────────────────────────
--
-- A result is only meaningful alongside the assumptions that produced it: the
-- fee, the slippage, the execution timing, the exact parameters. Storing them
-- as a blob beside the numbers is what makes a saved result reproducible, and
-- `engine_version` plus `strategy_version` say whether today's code would
-- still produce it.
--
-- Same lockdown as the rest of the schema: Privy means auth.uid() is null, so
-- RLS is on with no policies and every query filters by user_id.
--
-- Safe to run against a database that already has these.
-- ---------------------------------------------------------------------------

create table if not exists public.backtest_results (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,

  -- What was asked for, as typed, so history reads like the user's own words.
  query       text,

  instrument   text not null,
  venue        text not null,
  timeframe    text not null,
  strategy_id  text not null,
  strategy_version integer not null,
  engine_version   text not null,

  started_at  timestamptz not null,
  ended_at    timestamptz not null,

  status      text not null default 'queued'
                check (status in ('queued','loading','simulating','complete','failed')),
  status_detail text,

  -- The full BacktestConfig, including costs and execution timing.
  config      jsonb,
  -- Computed metrics. Nulls inside are meaningful: see lib/backtest/metrics.
  metrics     jsonb,
  -- Trades and the equity curve.
  trades      jsonb,
  equity      jsonb,
  -- Robustness checks, when they were run.
  robustness  jsonb,

  quality     text check (quality in ('insufficient_data','insufficient_trades','valid','valid_with_warnings')),
  -- Every caveat, so a stored result still carries its own warnings.
  warnings    jsonb,

  error       text,

  created_at  timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists backtest_results_user_idx
  on public.backtest_results(user_id, created_at desc);

create index if not exists backtest_results_active_idx
  on public.backtest_results(created_at)
  where status not in ('complete', 'failed');

alter table public.backtest_results enable row level security;

-- ================ 0011_prediction_signals.sql ================
-- ---------------------------------------------------------------------------
-- Prediction market intelligence: signals, book history, alerts, watchlist.
--
-- Builds on 0008, which added the Polymarket account linkage and the
-- probability marks. Nothing here duplicates an existing table: positions and
-- orders stay upstream at the venue, notifications stay in the Telegram
-- preference row, and backtest_results (0010) remains the SPOT backtest store.
-- Prediction backtests are a different simulator over a different data shape
-- and carry their own success definition, so they are not forced into it.
--
-- Same lockdown as the rest of the schema: Privy means auth.uid() is null, so
-- RLS is enabled with no policies and row scoping is the query's job. The
-- service-role client bypasses RLS entirely — `.eq("user_id", ...)` IS the
-- tenant boundary, and every read in lib/prediction/ carries one.
--
-- Safe to run against a database that already has these.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Generated signals, and what became of them.
--
-- The signal JSON is stored whole rather than shredded into columns. It is an
-- AUDIT RECORD: the exact object a user was shown, including the evidence and
-- the thresholds in force at the time. Normalising it would mean a later
-- schema change silently rewrites history, and a win rate attributed to a
-- rule nobody can reconstruct is not a measurement.
--
-- The queryable fields are lifted out alongside it for indexing only.
-- ---------------------------------------------------------------------------

create table if not exists public.prediction_signals (
  id          uuid primary key default gen_random_uuid(),
  -- Null for a signal generated by a scan rather than for one person.
  user_id     uuid references public.profiles(id) on delete cascade,

  market_id   text not null,
  condition_id text,
  token_id    text not null,

  strategy_id      text not null,
  strategy_version text not null,

  direction   text not null
                check (direction in ('long_yes','long_no','long_outcome','neutral','watch')),
  strength    text not null check (strength in ('low','medium','high')),

  -- The whole PredictionTechnicalSignal, exactly as rendered.
  signal      jsonb not null,

  -- Lifecycle. A setup that never entered is neither a win nor a loss, which
  -- is why 'waiting_entry' and 'expired' are distinct from 'invalidated'.
  status      text not null default 'generated'
                check (status in ('generated','waiting_entry','entered','target_hit',
                                  'invalidated','expired','cancelled')),

  -- Forward tracking. Paper only: nothing here places an order.
  entry_filled_at timestamptz,
  entry_price     numeric check (entry_price > 0 and entry_price < 1),
  resolved_at     timestamptz,
  -- Signed probability points from entry. Null until resolved.
  result_points   numeric,

  generated_at timestamptz not null default now(),
  expires_at   timestamptz,
  updated_at   timestamptz not null default now()
);

create index if not exists prediction_signals_user_idx
  on public.prediction_signals(user_id, generated_at desc);

create index if not exists prediction_signals_market_idx
  on public.prediction_signals(market_id, generated_at desc);

-- The lifecycle worker's hot path: everything still being tracked.
create index if not exists prediction_signals_open_idx
  on public.prediction_signals(status, expires_at)
  where status in ('generated','waiting_entry','entered');

alter table public.prediction_signals enable row level security;

-- ---------------------------------------------------------------------------
-- Forward order-book features.
--
-- Polymarket publishes probability history but not historical DEPTH, so
-- order-book strategies have no comparable historical sample and report no
-- win rate (see lib/prediction/signal-backtest.ts). This table is how that
-- stops being true: features are recorded as they are observed, so the
-- sample accumulates from real observations rather than a reconstruction.
--
-- Deliberately NOT a raw update log. Storing every WebSocket frame forever
-- costs gigabytes per market per month to answer questions that the derived
-- features answer directly. One row per token per sampling interval.
-- ---------------------------------------------------------------------------

create table if not exists public.prediction_book_snapshots (
  id          bigserial primary key,
  token_id    text not null,
  market_id   text not null,

  best_bid    numeric,
  best_ask    numeric,
  midpoint    numeric,
  microprice  numeric,
  spread      numeric,

  bid_depth_1  numeric,
  ask_depth_1  numeric,
  bid_depth_5  numeric,
  ask_depth_5  numeric,
  imbalance_5  numeric check (imbalance_5 >= -1 and imbalance_5 <= 1),

  -- Which transport produced it. A snapshot is not a live observation, and
  -- a sample pooled across both without this column cannot be split later.
  transport   text not null default 'rest_snapshot'
                check (transport in ('rest_snapshot','realtime')),

  recorded_at timestamptz not null default now()
);

create index if not exists prediction_book_snapshots_token_idx
  on public.prediction_book_snapshots(token_id, recorded_at desc);

-- Retention sweeps read this. Compression and pruning live in the worker.
create index if not exists prediction_book_snapshots_recorded_idx
  on public.prediction_book_snapshots(recorded_at);

alter table public.prediction_book_snapshots enable row level security;

-- ---------------------------------------------------------------------------
-- Alert rules.
--
-- Separate from price_alerts (0007): that table keys on a SYMBOL and a spot
-- price. A prediction alert keys on an outcome token, and half of its kinds
-- are not price thresholds at all — imbalance, spread, and the signal
-- lifecycle events. Forcing both into one table would mean a symbol column
-- that is null for half the rows and a direction column that means different
-- things per kind.
--
-- `state` is what stops an alert firing on every tick: a threshold rule that
-- has fired sits in 'triggered' until the condition clears and re-arms it.
-- ---------------------------------------------------------------------------

create table if not exists public.prediction_alert_rules (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,

  market_id   text not null,
  token_id    text,
  market_question text,
  outcome_label   text,

  kind        text not null
                check (kind in ('price_above','price_below','probability_change',
                                'orderbook_imbalance','spread_expansion','spread_compression',
                                'liquidity_change','signal_new','signal_entry','signal_target',
                                'signal_invalidated','signal_expired','market_resolution')),

  -- The level, in the unit the kind implies: 0–1 for price, −1..1 for
  -- imbalance, probability POINTS for a change, dollars for liquidity.
  threshold   numeric,

  -- Set for the signal_* kinds. Refers to a stored signal id, never to model
  -- text — an alert that names a setup must name the exact one it watched.
  signal_id   uuid references public.prediction_signals(id) on delete cascade,

  -- armed -> triggered -> armed. Never fires twice without re-arming.
  state       text not null default 'armed' check (state in ('armed','triggered','disabled')),
  last_value  numeric,
  triggered_at timestamptz,
  -- Suppresses a re-fire for this long even after the condition clears.
  cooldown_seconds integer not null default 300 check (cooldown_seconds >= 0),

  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists prediction_alert_rules_user_idx
  on public.prediction_alert_rules(user_id, created_at desc);

-- The evaluator's hot path.
create index if not exists prediction_alert_rules_armed_idx
  on public.prediction_alert_rules(token_id)
  where state = 'armed';

-- One rule per user per market/outcome/kind/threshold. Re-sending the same
-- request re-arms rather than stacking duplicates that all fire together.
create unique index if not exists prediction_alert_rules_unique_idx
  on public.prediction_alert_rules(
    user_id, market_id, coalesce(token_id, ''), kind, coalesce(threshold, -999)
  );

alter table public.prediction_alert_rules enable row level security;

-- ---------------------------------------------------------------------------
-- Watchlist. What a user wants kept warm.
--
-- Also the subscription manager's persistence: the reference counts in
-- lib/prediction/state.ts live in process memory and do not survive a
-- restart, so this is what tells a fresh process which markets to re-watch.
-- ---------------------------------------------------------------------------

create table if not exists public.prediction_watchlist (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  market_id   text not null,
  token_id    text,
  market_question text,
  added_at    timestamptz not null default now(),
  primary key (user_id, market_id)
);

create index if not exists prediction_watchlist_market_idx
  on public.prediction_watchlist(market_id);

alter table public.prediction_watchlist enable row level security;

-- ============= 0012_prepared_action_signature.sql =============
-- ---------------------------------------------------------------------------
-- The evidence behind a confirmed prepared action.
--
-- A prepared swap becomes `confirmed` only once the person's wallet signed it
-- and it landed. The signature is that proof, checked against the chain by
-- /api/actions before the row changes — and kept here, so the record says
-- which transaction did it rather than only that something did.
--
-- Null for every other status, and for rows confirmed before this column.
--
-- Safe to run against a database that already has it.
-- ---------------------------------------------------------------------------

alter table public.prepared_actions
  add column if not exists confirmed_signature text;

-- ================= 0013_delivery_schedule.sql =================
-- ---------------------------------------------------------------------------
-- The delivery tick, scheduled by the database.
--
-- Notifications are checked every five minutes. Vercel's Hobby plan only
-- runs a cron once a day — and fails the deploy when one is set more often —
-- so the schedule lives here instead: pg_cron fires every five minutes and
-- pg_net calls the API's delivery route(s) with the shared CRON_SECRET.
-- vercel.json keeps one daily run as a fallback. A duplicate call is
-- harmless: every send is claimed once, through a unique constraint, before
-- it goes out.
--
-- The API URL and the secret are NOT in this file. They live in Supabase
-- Vault, set once by hand (see supabase/SCHEDULER.md):
--
--   select vault.create_secret('https://api.getelyra.xyz', 'elyra_api_url');
--   select vault.create_secret('<the CRON_SECRET set in Vercel>', 'elyra_cron_secret');
--
-- Until both exist the tick does nothing, so applying this file is safe on a
-- database that is not wired to a deployment yet.
--
-- Safe to run more than once.
-- ---------------------------------------------------------------------------

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.elyra_delivery_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  base   text;
  secret text;
  route  text;
begin
  select decrypted_secret into base   from vault.decrypted_secrets where name = 'elyra_api_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'elyra_cron_secret';
  if base is null or secret is null then
    return;
  end if;

  -- One route delivers every channel: Telegram, the app's inbox and push.
  foreach route in array array['/api/notifications/deliver'] loop
    perform net.http_get(
      url := rtrim(base, '/') || route,
      headers := jsonb_build_object('Authorization', 'Bearer ' || secret),
      -- A pass can take minutes; the route's own ceiling is 300s.
      timeout_milliseconds := 300000
    );
  end loop;
end;
$$;

-- Functions in `public` are callable through the REST API. This one is for
-- the scheduler only.
revoke execute on function public.elyra_delivery_tick() from public, anon, authenticated;

-- Scheduling under an existing name replaces that job, so this stays one job.
select cron.schedule('elyra-delivery', '*/5 * * * *', 'select public.elyra_delivery_tick()');

-- ==================== 0014_android_app.sql ====================
-- ---------------------------------------------------------------------------
-- The Android app: push devices, the in-app inbox, an ordered watchlist, and
-- actions the agent prepares.
--
-- The app shares this database with the website, so everything here is
-- ADDITIVE: no table is renamed or dropped, and every existing row keeps its
-- meaning. The Telegram tables stay, because the website still uses them.
-- The app never touches them.
--
-- Same lockdown as the rest of the schema: Privy means auth.uid() is null,
-- so RLS is enabled with no policies, the service-role client is the only
-- writer, and every query filters by user_id.
--
-- Safe to run more than once.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Push devices.
--
-- One row per installed app that has registered for notifications. A token
-- belongs to one account at a time: when another account signs in on the
-- same phone, the row moves to that account rather than being shared, so
-- one person's alerts never reach another person's lock screen.
--
-- A device is disabled, not deleted, when Expo reports it unregistered —
-- the reason stays visible for diagnosis, and the next registration from
-- that phone clears it.
-- ---------------------------------------------------------------------------

create table if not exists public.push_devices (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id) on delete cascade,
  expo_push_token  text not null unique,
  platform         text not null check (platform in ('android', 'ios')),
  app_version      text not null,
  device_name      text,
  created_at       timestamptz not null default now(),
  last_seen_at     timestamptz not null default now(),
  disabled_at      timestamptz,
  disabled_reason  text
);

create index if not exists push_devices_user_idx
  on public.push_devices(user_id)
  where disabled_at is null;

alter table public.push_devices enable row level security;

-- ---------------------------------------------------------------------------
-- The inbox.
--
-- Every notification the app is sent also lands here, so nothing depends on
-- a push arriving: a denied permission, a dropped push or a cleared lock
-- screen still leaves the message in the app. `data` carries what a tap
-- opens (the route and the ids it needs), never a figure the body does not
-- already state.
-- ---------------------------------------------------------------------------

create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  kind        text not null check (kind in (
                'price_alert',
                'liquidation',
                'large_move',
                'prediction_move',
                'prediction_order',
                'prediction_resolution',
                'prediction_signal',
                'daily_summary',
                'system')),
  title       text not null,
  body        text not null,
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  read_at     timestamptz
);

create index if not exists notifications_user_idx
  on public.notifications(user_id, created_at desc);

-- The unread badge counts these; it never scans the whole inbox.
create index if not exists notifications_unread_idx
  on public.notifications(user_id)
  where read_at is null;

alter table public.notifications enable row level security;

-- ---------------------------------------------------------------------------
-- The watchlist, ordered.
--
-- The table already exists with (user_id, symbol) as its primary key, so a
-- symbol is already unique per account. The app lets a person reorder it,
-- which needs a position. Existing rows are numbered in the order they were
-- added, so nobody's list reshuffles when this runs.
-- ---------------------------------------------------------------------------

alter table public.watchlist
  add column if not exists position integer;

update public.watchlist w
set position = numbered.rn
from (
  select user_id, symbol,
         row_number() over (partition by user_id order by added_at, symbol) - 1 as rn
  from public.watchlist
) numbered
where w.user_id = numbered.user_id
  and w.symbol = numbered.symbol
  and w.position is null;

create index if not exists watchlist_user_position_idx
  on public.watchlist(user_id, position);

-- ---------------------------------------------------------------------------
-- Prepared actions from the app.
--
-- 'web' and 'telegram' stay valid for the website's existing rows. 'app' is
-- an action prepared in the Android app; 'agent' is one an assistant answer
-- prepared, shown as a review card. The opaque `token` stays: the website's
-- Telegram buttons still resolve by it, and every new row gets one from the
-- same generator.
-- ---------------------------------------------------------------------------

alter table public.prepared_actions
  drop constraint if exists prepared_actions_surface_check;

alter table public.prepared_actions
  add constraint prepared_actions_surface_check
  check (surface in ('web', 'telegram', 'app', 'agent'));

-- =================== 0015_push_receipts.sql ===================
-- ---------------------------------------------------------------------------
-- Push receipts, and one delivery route for every channel.
--
-- Expo answers a push with a ticket at once, but whether the phone's push
-- service actually took it — or reported the device gone — arrives later as a
-- receipt. Expo asks for receipts to be read about fifteen minutes on, which
-- is a later delivery run, so the ticket ids wait here in between. A receipt
-- saying DeviceNotRegistered disables the device; any other error is kept on
-- the row for diagnosis.
--
-- The delivery tick now calls /api/notifications/deliver, which sends to every
-- channel — the website's Telegram chat, the app's inbox and push — from one
-- claim per event. /api/telegram/deliver runs the same pass, so calling both
-- would only find every event already claimed.
--
-- Additive, and safe to run more than once.
-- ---------------------------------------------------------------------------

create table if not exists public.push_tickets (
  -- Expo's ticket id, which is also the receipt id.
  id               text primary key,
  device_id        uuid not null references public.push_devices(id) on delete cascade,
  notification_id  uuid references public.notifications(id) on delete set null,
  created_at       timestamptz not null default now(),
  checked_at       timestamptz,
  -- 'ok', or the receipt's error, e.g. 'DeviceNotRegistered'.
  receipt_status   text,
  receipt_message  text
);

create index if not exists push_tickets_unchecked_idx
  on public.push_tickets(created_at)
  where checked_at is null;

alter table public.push_tickets enable row level security;

-- The scheduled tick: one route, every channel. Replaces 0013's definition.
-- Only where pg_net and Vault exist (every Supabase project); a plain
-- Postgres skips this block.
do $migration$
begin
  if exists (select 1 from pg_extension where extname = 'pg_net') then
    execute $function$
      create or replace function public.elyra_delivery_tick()
      returns void
      language plpgsql
      security definer
      set search_path = ''
      as $body$
      declare
        base   text;
        secret text;
        route  text;
      begin
        select decrypted_secret into base   from vault.decrypted_secrets where name = 'elyra_api_url';
        select decrypted_secret into secret from vault.decrypted_secrets where name = 'elyra_cron_secret';
        if base is null or secret is null then
          return;
        end if;

        foreach route in array array['/api/notifications/deliver'] loop
          perform net.http_get(
            url := rtrim(base, '/') || route,
            headers := jsonb_build_object('Authorization', 'Bearer ' || secret),
            timeout_milliseconds := 300000
          );
        end loop;
      end;
      $body$;
    $function$;
    execute 'revoke execute on function public.elyra_delivery_tick() from public, anon, authenticated';
  end if;
end;
$migration$;

-- ============= 0016_app_notification_accounts.sql =============
-- Inbox reachability is independent of push permission and token registration.
create table if not exists public.app_notification_accounts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  last_seen_at timestamptz not null default now()
);
alter table public.app_notification_accounts enable row level security;
-- Only authenticated API routes using the service role access this table.
insert into public.app_notification_accounts (user_id)
select distinct user_id from public.push_devices on conflict (user_id) do nothing;

-- ============== 0017_intelligent_portfolios.sql ==============
-- ---------------------------------------------------------------------------
-- Intelligent Portfolios: what each landed swap added to a portfolio.
--
-- A portfolio is bought into the person's own wallet, one swap per holding,
-- so the wallet alone cannot say which NVIDIA tokens belong to "AI leaders"
-- and which to "High growth" — two portfolios can hold the same token. This
-- ledger is how a position is attributed: one row per token a proven swap
-- moved, keyed by its signature.
--
-- A row is written only after /api/invest/fills has read the transaction
-- from the chain: it landed, it succeeded, this account's wallet signed it,
-- and the amount is the wallet's actual token balance change in it — never a
-- quote, never a figure the browser sent. A position is the sum of its rows.
--
-- `unique (signature, mint)` is the idempotency boundary: a retried or
-- replayed record of the same swap changes nothing, and one swap cannot be
-- counted toward two portfolios.
--
-- Same lockdown as the rest of the schema: RLS on with no policies, the
-- service-role client the only writer, every query filtered by user_id.
-- Deleting an account cascades from profiles. Additive; safe to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.portfolio_fills (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,

  -- lib/invest/catalog.ts ids. Text, not an enum: the catalog is code.
  portfolio_id  text not null,

  signature     text not null,
  mint          text not null,

  -- The wallet's balance change for this mint in this transaction, in base
  -- units: positive for a buy, negative for a sale. Numeric, because a
  -- nine-decimal token overflows a bigint long before it is a large holding.
  delta_units   numeric not null check (delta_units <> 0),
  decimals      integer not null check (decimals between 0 and 18),

  created_at    timestamptz not null default now(),

  unique (signature, mint)
);

create index if not exists portfolio_fills_user_idx
  on public.portfolio_fills(user_id, portfolio_id);

alter table public.portfolio_fills enable row level security;

-- ================ 0018_trading_automation.sql ================
-- ---------------------------------------------------------------------------
-- Trading automation: rules a person sets, and the positions Elyra opens
-- for them on Hyperliquid.
--
-- Execution runs on a Hyperliquid API wallet ("agent") that the person
-- approves from their own wallet. An agent can place and cancel orders for
-- the account and cannot withdraw, transfer, or approve anything — so the
-- key stored here can lose money only by trading, inside the limits below
-- and in lib/autotrade/rules.ts, and the person can revoke it on Hyperliquid
-- at any time without Elyra.
--
-- The key is encrypted with CREDENTIALS_ENC_KEY (lib/crypto/credentials.ts),
-- like exchange API secrets, and is never returned by any route.
--
-- `unique (rule_id, signal_at)` is the idempotency boundary: one rule enters
-- at most once per bar, however many ticks overlap. A position row is
-- written BEFORE its order is sent, so a tick that dies mid-order leaves an
-- `opening` row to reconcile rather than a position nobody recorded.
--
-- Same lockdown as the rest of the schema: RLS on with no policies, the
-- service-role client the only writer, every query filtered by user_id.
-- Deleting an account cascades from profiles. Additive; safe to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.trading_settings (
  user_id               uuid primary key references public.profiles(id) on delete cascade,
  -- Stops every new entry, account-wide. Open positions keep their TP and SL.
  paused                boolean not null default false,
  daily_loss_limit_usd  numeric not null default 100 check (daily_loss_limit_usd > 0 and daily_loss_limit_usd <= 5000),
  max_open_positions    integer not null default 3 check (max_open_positions between 1 and 5),
  updated_at            timestamptz not null default now()
);

alter table public.trading_settings enable row level security;

create table if not exists public.trading_agents (
  user_id          uuid primary key references public.profiles(id) on delete cascade,
  network          text not null check (network in ('mainnet', 'testnet')),
  -- The person's Hyperliquid account: the wallet that approved the agent.
  account_address  text not null,
  agent_address    text not null,
  agent_key        text not null,
  -- The nonce of the approval the person signs; checked when it comes back.
  approval_nonce   bigint not null,
  approved_at      timestamptz,
  created_at       timestamptz not null default now()
);

alter table public.trading_agents enable row level security;

create table if not exists public.trading_rules (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id) on delete cascade,
  name             text not null,
  coin             text not null,
  strategy_id      text not null,
  params           jsonb not null default '{}'::jsonb,
  interval         text not null check (interval in ('15m', '1h', '4h', '1d')),
  size_usd         numeric not null check (size_usd >= 12 and size_usd <= 5000),
  leverage         integer not null check (leverage between 1 and 5),
  take_profit_pct  numeric not null check (take_profit_pct > 0),
  stop_loss_pct    numeric not null check (stop_loss_pct > 0),
  mode             text not null default 'paper' check (mode in ('paper', 'live')),
  enabled          boolean not null default true,
  -- Close time of the last bar this rule entered on.
  last_signal_at   timestamptz,
  -- What the scheduler saw last, in words, for the rule's row.
  last_checked_at  timestamptz,
  last_note        text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists trading_rules_enabled_idx on public.trading_rules(enabled) where enabled;
create index if not exists trading_rules_user_idx on public.trading_rules(user_id);

alter table public.trading_rules enable row level security;

create table if not exists public.trading_positions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles(id) on delete cascade,
  rule_id           uuid references public.trading_rules(id) on delete set null,
  rule_name         text not null,
  mode              text not null check (mode in ('paper', 'live')),
  network           text,
  coin              text not null,
  side              text not null default 'long' check (side in ('long')),
  size              numeric not null check (size > 0),
  entry_price       numeric not null check (entry_price > 0),
  take_profit       numeric not null,
  stop_loss         numeric not null,
  -- The bar close the entry was taken on.
  signal_at         timestamptz not null,
  entry_reason      text,
  entry_cloid       text,
  tp_cloid          text,
  sl_cloid          text,
  status            text not null check (status in ('opening', 'open', 'closed', 'failed')),
  exit_price        numeric,
  exit_reason       text,
  realised_pnl_usd  numeric,
  error             text,
  opened_at         timestamptz not null default now(),
  closed_at         timestamptz,
  unique (rule_id, signal_at)
);

create index if not exists trading_positions_user_idx on public.trading_positions(user_id, opened_at desc);
create index if not exists trading_positions_open_idx on public.trading_positions(status) where status in ('opening', 'open');

alter table public.trading_positions enable row level security;

-- ================== 0019_trading_shorts.sql ==================
-- ---------------------------------------------------------------------------
-- Trading automation: short rules.
--
-- A rule now says which side it trades. A short rule runs its strategy on the
-- price chart turned upside down (lib/autotrade/rules.ts `mirrorCandles`)
-- and sells to open, with its take-profit below the entry and its stop above.
--
-- Additive, and safe to run whether or not 0018 already ran: existing rules
-- and positions are longs, which is what the default says.
-- ---------------------------------------------------------------------------

alter table public.trading_rules
  add column if not exists side text not null default 'long';

do $migration$
begin
  if not exists (select 1 from pg_constraint where conname = 'trading_rules_side_check') then
    alter table public.trading_rules
      add constraint trading_rules_side_check check (side in ('long', 'short'));
  end if;
end
$migration$;

-- 0018 allowed only longs. Replaced, not stacked, so a short can be recorded.
alter table public.trading_positions drop constraint if exists trading_positions_side_check;
alter table public.trading_positions
  add constraint trading_positions_side_check check (side in ('long', 'short'));

-- =============== 0020_trading_limit_orders.sql ===============
-- ---------------------------------------------------------------------------
-- Trading automation: limit orders, and what paper-trade analysis needs.
--
-- A limit order opens a long or a short when the price reaches a level, with
-- its take-profit and stop-loss attached. A live one rests on Hyperliquid's
-- book (its client order ids are kept here), so it fills whether or not
-- Elyra is open; the five-minute check learns of the fill and records the
-- position. A paper one is filled by that check when a bar trades through
-- the level.
--
-- Positions now record the leverage they were opened at, so the analysis can
-- band by it, and where they came from: a rule or a limit order.
--
-- Same lockdown as the rest of the schema. Additive; safe to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.trading_orders (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  mode          text not null check (mode in ('paper', 'live')),
  network       text,
  coin          text not null,
  side          text not null check (side in ('long', 'short')),
  limit_price   numeric not null check (limit_price > 0),
  size_usd      numeric not null check (size_usd >= 12 and size_usd <= 5000),
  leverage      integer not null check (leverage between 1 and 5),
  take_profit   numeric not null check (take_profit > 0),
  stop_loss     numeric not null check (stop_loss > 0),
  status        text not null check (status in ('open', 'filled', 'cancelled', 'failed')),
  entry_cloid   text,
  tp_cloid      text,
  sl_cloid      text,
  position_id   uuid references public.trading_positions(id) on delete set null,
  error         text,
  created_at    timestamptz not null default now(),
  filled_at     timestamptz,
  cancelled_at  timestamptz
);

create index if not exists trading_orders_user_idx on public.trading_orders(user_id, created_at desc);
create index if not exists trading_orders_open_idx on public.trading_orders(status) where status = 'open';

alter table public.trading_orders enable row level security;

alter table public.trading_positions add column if not exists leverage integer;
alter table public.trading_positions add column if not exists origin text not null default 'rule';

do $migration$
begin
  if not exists (select 1 from pg_constraint where conname = 'trading_positions_origin_check') then
    alter table public.trading_positions
      add constraint trading_positions_origin_check check (origin in ('rule', 'order'));
  end if;
end
$migration$;

-- ======================= 0021_arena.sql =======================
-- ---------------------------------------------------------------------------
-- Elyra Arena, phase 1: trade reviews, calls with receipts, the daily chart
-- puzzle, and the groups and profiles that decide who sees what.
--
-- Points and paper only. Nothing here holds, moves or promises money: no
-- buy-ins, prizes, wagers, escrow or deposits (docs/ARENA_REAL_MONEY.md).
--
-- Calls are append-only: there is no update path in the API for a call's
-- statement, and its receipt is a SHA-256 over the canonical text and the
-- server timestamp, so a call cannot be quietly rewritten after the fact.
-- `onchain_signature` is reserved for a Solana memo the person signs later.
--
-- Same lockdown as the rest of the schema: RLS on with no policies, the
-- service-role client the only writer, every query filtered by user_id.
-- Additive; safe to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.trade_reviews (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles(id) on delete cascade,
  position_id    uuid not null unique references public.trading_positions(id) on delete cascade,
  label          text not null check (label in ('brilliant', 'great', 'good', 'inaccuracy', 'mistake', 'blunder')),
  -- What the label and the coaching were computed from, exactly.
  facts          jsonb not null,
  coaching       text not null,
  -- The model that wrote the coaching, or 'fallback' when the code did.
  coaching_model text not null,
  created_at     timestamptz not null default now()
);
create index if not exists trade_reviews_user_idx on public.trade_reviews(user_id, created_at desc);
alter table public.trade_reviews enable row level security;

create table if not exists public.arena_profiles (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  -- Chosen by the person, lower-case; never the wallet address.
  handle     text unique check (handle ~ '^[a-z0-9_]{3,20}$'),
  public     boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.arena_profiles enable row level security;

create table if not exists public.arena_groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 40),
  invite_code text not null unique,
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now()
);
alter table public.arena_groups enable row level security;

create table if not exists public.arena_group_members (
  group_id  uuid not null references public.arena_groups(id) on delete cascade,
  user_id   uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists arena_group_members_user_idx on public.arena_group_members(user_id);
alter table public.arena_group_members enable row level security;

create table if not exists public.arena_calls (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles(id) on delete cascade,
  market            text not null,
  direction         text not null check (direction in ('above', 'below')),
  price             numeric not null check (price > 0),
  resolves_at       timestamptz not null,
  confidence        integer not null check (confidence between 50 and 99),
  visibility        text not null default 'private' check (visibility in ('private', 'groups', 'public')),
  statement         text not null,
  receipt           text not null,
  created_at        timestamptz not null,
  status            text not null default 'open' check (status in ('open', 'hit', 'miss', 'void')),
  settled_price     numeric,
  settled_source    text,
  settled_at        timestamptz,
  brier             numeric,
  -- The hit card or the eulogy, written once the call settles.
  card              text,
  card_model        text,
  onchain_signature text
);
create index if not exists arena_calls_user_idx on public.arena_calls(user_id, created_at desc);
create index if not exists arena_calls_open_idx on public.arena_calls(resolves_at) where status = 'open';
alter table public.arena_calls enable row level security;

create table if not exists public.arena_call_backings (
  id             uuid primary key default gen_random_uuid(),
  call_id        uuid not null references public.arena_calls(id) on delete cascade,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  stance         text not null check (stance in ('tail', 'fade')),
  points         integer not null check (points between 1 and 100),
  -- The ISO week the points came out of, e.g. '2026-W46'.
  week           text not null,
  settled_points integer,
  created_at     timestamptz not null default now(),
  unique (call_id, user_id)
);
create index if not exists arena_call_backings_user_idx on public.arena_call_backings(user_id, week);
alter table public.arena_call_backings enable row level security;

create table if not exists public.arena_puzzle_days (
  puzzle_date  date primary key,
  number       integer not null,
  market       text not null,
  interval     text not null,
  -- Close time of the last visible bar.
  ends_at      timestamptz not null,
  -- Visible bars, rebased so the first close is 100; the future is not here.
  visible      jsonb not null,
  -- The hidden answer and the bars that reveal it.
  outcome      text not null check (outcome in ('up', 'down')),
  change_pct   numeric not null,
  reveal       jsonb not null,
  bot_direction text not null check (bot_direction in ('up', 'down')),
  bot_correct  boolean not null,
  -- The momentum bot's rating after this puzzle.
  bot_rating   numeric not null,
  created_at   timestamptz not null default now()
);
alter table public.arena_puzzle_days enable row level security;

create table if not exists public.arena_puzzle_answers (
  user_id       uuid not null references public.profiles(id) on delete cascade,
  puzzle_date   date not null references public.arena_puzzle_days(puzzle_date) on delete cascade,
  direction     text not null check (direction in ('up', 'down')),
  confidence    integer not null check (confidence between 50 and 99),
  correct       boolean not null,
  rating_before numeric not null,
  rating_after  numeric not null,
  streak        integer not null,
  created_at    timestamptz not null default now(),
  primary key (user_id, puzzle_date)
);
alter table public.arena_puzzle_answers enable row level security;

-- ==================== 0022_agent_keys.sql ====================
-- ---------------------------------------------------------------------------
-- 0022 — Agent keys: Elyra's live context for outside AI agents.
--
-- A person creates a key in Connections and gives it to an agent (Claude,
-- ChatGPT, a bot of their own). The agent calls Elyra's MCP endpoint
-- (/api/mcp) or its REST mirror (/api/v1/tools) with that key. Every tool it
-- can reach only reads: market data always, and the person's own portfolio
-- only when the key was created with the `account` scope.
--
-- Only a SHA-256 of the key is stored; the key itself is shown once. A key is
-- revoked, never deleted, so its usage history stays attributable.
--
-- RLS on, no policies: the server reads and writes with the service role.
-- ---------------------------------------------------------------------------

create table if not exists public.agent_keys (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  name          text not null check (length(name) between 1 and 60),
  -- The first characters of the key, for recognising it in a list.
  prefix        text not null,
  key_hash      text not null unique,
  scopes        text[] not null default array['market']::text[]
                  check (scopes <@ array['market', 'account']::text[] and 'market' = any(scopes)),
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz,
  revoked_at    timestamptz
);

create index if not exists agent_keys_user_idx on public.agent_keys(user_id, created_at desc);

alter table public.agent_keys enable row level security;

-- Calls per key per UTC day, for the daily cap.
create table if not exists public.agent_key_usage (
  key_id  uuid not null references public.agent_keys(id) on delete cascade,
  day     date not null,
  calls   int not null default 0,
  primary key (key_id, day)
);

alter table public.agent_key_usage enable row level security;

-- Check and count one call in a single statement, so two concurrent calls at
-- `limit - 1` cannot both pass (the same shape as claim_agent_run).
create or replace function public.claim_agent_key_call(p_key_id uuid, p_limit int)
returns table (allowed boolean, calls int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day   date := (now() at time zone 'utc')::date;
  v_calls int;
begin
  insert into public.agent_key_usage as u (key_id, day, calls)
  values (p_key_id, v_day, 1)
  on conflict (key_id, day) do update
     set calls = u.calls + 1
   where u.calls < p_limit
  returning u.calls into v_calls;

  if v_calls is not null then
    return query select true, v_calls;
    return;
  end if;

  select u.calls into v_calls
    from public.agent_key_usage u
   where u.key_id = p_key_id and u.day = v_day;
  return query select false, coalesce(v_calls, p_limit);
end;
$$;

revoke all on function public.claim_agent_key_call(uuid, int) from public, anon, authenticated;

-- ====================== 0023_events.sql ======================
-- ---------------------------------------------------------------------------
-- 0023 — Events: crypto's history and Elyra's AI posts, as a feed.
--
-- Only Elyra's AI posts. People react and save; nobody else posts or
-- comments, so there is nothing to moderate. The feed mixes three sources:
--
--   - event_posts (here): what the AI writes from time to time on the
--     five-minute tick — a new hack as DefiLlama records it, a large move in
--     a major coin, and "on this day" — each written from computed facts and
--     held to their numbers (lib/arena/writer.ts);
--   - DefiLlama's hack list, read live;
--   - a reviewed list of milestones kept in code (lib/events/history.ts).
--
-- A reaction or a save is keyed by the item's key — "post:<uuid>",
-- "hack:<id>" or "milestone:<slug>" — so the same table covers all three.
--
-- RLS on, no policies: the server reads and writes with the service role.
-- ---------------------------------------------------------------------------

create table if not exists public.event_posts (
  id           uuid primary key default gen_random_uuid(),
  -- What the post is about, unique, so a tick never posts the same thing
  -- twice: "hack:<defillama id>", "move:BTC:2026-11-11", "onthisday:2026-11-11".
  post_key     text not null unique,
  kind         text not null check (kind in ('hack', 'move', 'onthisday')),
  -- The feed item it is about, if any ("hack:123", "milestone:the-merge").
  refers_to    text,
  title        text not null check (length(title) between 1 and 160),
  body         text not null check (length(body) between 1 and 1200),
  facts        jsonb not null default '[]'::jsonb,
  model        text not null,
  amount_usd   numeric,
  chains       text[] not null default '{}',
  source_url   text,
  occurred_at  timestamptz not null,
  created_at   timestamptz not null default now()
);

create index if not exists event_posts_created_idx on public.event_posts(created_at desc);

alter table public.event_posts enable row level security;

create table if not exists public.event_marks (
  item_key    text not null check (item_key ~ '^(post|hack|milestone):[A-Za-z0-9._-]{1,80}$'),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  mark        text not null check (mark in ('like', 'save')),
  created_at  timestamptz not null default now(),
  primary key (item_key, user_id, mark)
);

create index if not exists event_marks_user_idx on public.event_marks(user_id, mark, created_at desc);

alter table public.event_marks enable row level security;

-- ==================== 0024_agent_rails.sql ====================
-- ---------------------------------------------------------------------------
-- 0024 — Agent rails: the permissioned path between AI agents and money.
--
-- An outside agent holds an Elyra agent key (0022), never a wallet key. The
-- person who owns the key grants it a MANDATE: which kinds of transaction it
-- may ask for, which assets, a per-intent and a daily dollar cap, which payees
-- it may pay, when the grant ends, and whether perp orders may run without a
-- review. The agent then submits INTENTS — a swap, a stablecoin payment, a
-- perp order — and Elyra decides each one against the mandate and a
-- sanctions screen, then routes it: the person approves and signs it in their
-- own wallet, or (perp orders only, within the mandate) it runs through the
-- Hyperliquid API wallet they already approved, which cannot withdraw.
--
-- Every step is written to RAILS_LEDGER, an append-only chain per account:
-- each event carries the SHA-256 of the one before it, so the history of
-- what every agent asked for, what was decided and what settled on-chain is
-- tamper-evident and can be verified by anyone holding the export.
--
-- PAYMENT_REQUESTS let an agent (or the person) get paid in USDC on Solana: a
-- Solana Pay request with a reference key, settled when the chain shows a
-- transfer of at least the amount to the recipient that carries the
-- reference.
--
-- RLS on, no policies: the server reads and writes with the service role.
-- Additive; safe to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.agent_mandates (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  key_id          uuid not null references public.agent_keys(id) on delete cascade,
  kinds           text[] not null
                    check (cardinality(kinds) > 0
                           and kinds <@ array['swap', 'payment', 'perp_order', 'payment_request']::text[]),
  -- Null: any asset the action itself allows. Otherwise upper-case symbols.
  assets          text[],
  per_intent_usd  numeric not null check (per_intent_usd > 0 and per_intent_usd <= 10000),
  daily_usd       numeric not null check (daily_usd >= per_intent_usd and daily_usd <= 50000),
  -- Empty: any payee that passes screening. Otherwise the only addresses a payment may go to.
  payees          text[] not null default '{}',
  -- Perp orders within the mandate run without a review (through the API wallet, which cannot withdraw).
  auto_perps      boolean not null default false,
  -- Perp orders may go live (still subject to the server's own live switch and the approved key).
  live_perps      boolean not null default false,
  expires_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  revoked_at      timestamptz
);

-- One live mandate per key.
create unique index if not exists agent_mandates_live_key_idx
  on public.agent_mandates(key_id) where revoked_at is null;
create index if not exists agent_mandates_user_idx on public.agent_mandates(user_id, created_at desc);

alter table public.agent_mandates enable row level security;

create table if not exists public.agent_intents (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  key_id        uuid not null references public.agent_keys(id) on delete cascade,
  kind          text not null check (kind in ('swap', 'payment', 'perp_order')),
  -- The intent as Elyra normalised it: resolved symbols, base units, the payee.
  params        jsonb not null,
  usd_value     numeric,
  status        text not null check (status in
                  ('rejected', 'pending', 'approved', 'executed', 'declined', 'expired', 'failed')),
  reasons       text[] not null default '{}',
  -- The agent's own words for why. Untrusted text: shown as text, never acted on.
  memo          text check (memo is null or length(memo) <= 280),
  screening     jsonb,
  -- What happened: the observed balance changes, or the order placed.
  result        jsonb,
  -- The transaction that carried it out. Unique: one signature settles one intent.
  signature     text unique,
  -- The ledger hash of the proposal: the agent's receipt.
  receipt       text,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  decided_at    timestamptz,
  settled_at    timestamptz
);

create index if not exists agent_intents_user_idx on public.agent_intents(user_id, created_at desc);
create index if not exists agent_intents_key_idx on public.agent_intents(key_id, created_at desc);
create index if not exists agent_intents_open_idx
  on public.agent_intents(expires_at) where status in ('pending', 'approved');

alter table public.agent_intents enable row level security;

create table if not exists public.rails_ledger (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  seq          integer not null check (seq > 0),
  -- The exact ISO time that was hashed, kept as text so it round-trips byte for byte.
  occurred_at  text not null,
  -- "person", "elyra", or "agent:<key id>".
  actor        text not null,
  event        text not null,
  subject_id   uuid,
  body         jsonb not null default '{}'::jsonb,
  prev_hash    text not null,
  hash         text not null unique,
  created_at   timestamptz not null default now(),
  -- A chain never forks: one event per position, one successor per event.
  unique (user_id, seq),
  unique (user_id, prev_hash)
);

create index if not exists rails_ledger_user_idx on public.rails_ledger(user_id, seq desc);

alter table public.rails_ledger enable row level security;

create table if not exists public.payment_requests (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  -- The agent key that asked for it, when an agent did.
  key_id          uuid references public.agent_keys(id) on delete set null,
  recipient       text not null,
  mint            text not null,
  amount_base     text not null check (amount_base ~ '^[1-9][0-9]*$'),
  decimals        integer not null check (decimals between 0 and 18),
  label           text not null check (length(label) between 1 and 80),
  memo            text check (memo is null or length(memo) <= 280),
  -- The Solana Pay reference: a public key with no private key, added to the
  -- payment so the chain can be asked for it.
  reference       text not null unique,
  status          text not null default 'open' check (status in ('open', 'paid', 'expired', 'cancelled')),
  paid_signature  text unique,
  paid_by         text,
  paid_at         timestamptz,
  expires_at      timestamptz not null,
  created_at      timestamptz not null default now()
);

create index if not exists payment_requests_user_idx on public.payment_requests(user_id, created_at desc);
create index if not exists payment_requests_open_idx
  on public.payment_requests(expires_at) where status = 'open';

alter table public.payment_requests enable row level security;

-- ===================== 0025_ai_funds.sql =====================
-- ---------------------------------------------------------------------------
-- 0025 — Autonomous AI funds.
--
-- A fund is a book of the person's own capital that an AI agent manages
-- (an agent key, 0022) inside a charter the person writes: the markets it
-- may trade, how large a position and how much gross exposure it may run,
-- how much leverage, and the drawdown and daily loss at which Elyra stops
-- it. Elyra is the fund's administrator and risk officer: it holds every
-- order to the charter before anything is sent, marks the book to market
-- on the five-minute tick, keeps the units and the high-water mark, halts
-- the fund and flattens it when the drawdown limit is reached, and seals
-- every lifecycle event — and each day's closing NAV — into the person's
-- ledger (rails_ledger, 0024).
--
-- Nothing is pooled and Elyra holds no key that can withdraw. A paper fund
-- trades virtual capital at Hyperliquid's prices; a live fund trades a
-- slice of the person's own Hyperliquid account through the API wallet
-- they approved (0018), which can trade and cannot withdraw. Capital is an
-- allocation of that account, never a transfer. Every fund starts on paper;
-- live is reached only by graduating a paper fund with a record.
--
-- Positions are the automation's own (trading_positions), tagged with the
-- fund, so the five-minute pass manages their exits like any other and the
-- Automation page lists them. One open position per coin per fund is a
-- database guarantee, not a check that two requests could both pass.
--
-- Same lockdown as the rest of the schema: RLS on with no policies, the
-- service-role client the only writer, every query filtered by user_id.
-- Additive; safe to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.ai_funds (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles(id) on delete cascade,
  -- The manager: the agent key whose tools run this fund. Null = no manager.
  key_id              uuid references public.agent_keys(id) on delete set null,
  name                text not null check (length(name) between 1 and 60),
  -- The person's brief to the manager, in their own words.
  objective           text not null check (length(objective) between 1 and 1200),
  mode                text not null check (mode in ('paper', 'live')),
  status              text not null default 'active'
                        check (status in ('active', 'paused', 'halted', 'winding_down', 'closed')),
  -- The charter. Bounds mirror lib/funds/policy.ts FUND_LIMITS.
  markets             text[] not null check (cardinality(markets) between 1 and 40),
  allow_shorts        boolean not null default true,
  max_position_pct    numeric not null check (max_position_pct >= 1 and max_position_pct <= 100),
  max_gross_exposure  numeric not null check (max_gross_exposure > 0 and max_gross_exposure <= 5),
  max_leverage        integer not null check (max_leverage between 1 and 5),
  max_positions       integer not null check (max_positions between 1 and 5),
  max_drawdown_pct    numeric not null check (max_drawdown_pct >= 2 and max_drawdown_pct <= 50),
  daily_loss_pct      numeric not null check (daily_loss_pct >= 0.5 and daily_loss_pct <= 20),
  -- Accounting, per unit (a unit starts at 100). Units themselves are the
  -- sum of ai_fund_flows; these are the marks the risk checks read.
  hwm_npu             numeric not null default 100 check (hwm_npu > 0),
  day_start_npu       numeric not null default 100 check (day_start_npu > 0),
  day_start_on        date,
  last_nav            numeric,
  last_npu            numeric,
  marked_at           timestamptz,
  halt_reason         text,
  -- A live fund names the paper fund it graduated from.
  predecessor_id      uuid references public.ai_funds(id) on delete set null,
  closed_reason       text check (closed_reason in ('wound_down', 'graduated')),
  final_report        jsonb,
  manager_seen_at     timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  closed_at           timestamptz
);

-- A key manages at most one open fund, so a manager's tools never need to
-- be told which fund they mean.
create unique index if not exists ai_funds_manager_idx
  on public.ai_funds(key_id) where key_id is not null and status <> 'closed';
create index if not exists ai_funds_user_idx on public.ai_funds(user_id, created_at desc);
create index if not exists ai_funds_open_idx on public.ai_funds(status) where status <> 'closed';

alter table public.ai_funds enable row level security;

-- Capital in and out, at the NAV per unit of the moment, so returns are
-- time-weighted: adding money never reads as performance.
create table if not exists public.ai_fund_flows (
  id          uuid primary key default gen_random_uuid(),
  fund_id     uuid not null references public.ai_funds(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  kind        text not null check (kind in ('subscribe', 'redeem')),
  amount_usd  numeric not null check (amount_usd > 0),
  npu         numeric not null check (npu > 0),
  units       numeric not null check (units > 0),
  created_at  timestamptz not null default now()
);

create index if not exists ai_fund_flows_fund_idx on public.ai_fund_flows(fund_id, created_at);

alter table public.ai_fund_flows enable row level security;

-- The book marked to market, at most once an hour.
create table if not exists public.ai_fund_marks (
  fund_id    uuid not null references public.ai_funds(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  bucket     timestamptz not null,
  nav        numeric not null,
  npu        numeric not null check (npu > 0),
  gross_usd  numeric not null default 0,
  positions  integer not null default 0,
  primary key (fund_id, bucket)
);

alter table public.ai_fund_marks enable row level security;

-- The manager's journal: its view and its reasons, in its own words. Shown
-- as the agent's text; never acted on, never put in a notice.
create table if not exists public.ai_fund_notes (
  id           uuid primary key default gen_random_uuid(),
  fund_id      uuid not null references public.ai_funds(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  key_id       uuid references public.agent_keys(id) on delete set null,
  position_id  uuid references public.trading_positions(id) on delete set null,
  body         text not null check (length(body) between 1 and 2000),
  created_at   timestamptz not null default now()
);

create index if not exists ai_fund_notes_fund_idx on public.ai_fund_notes(fund_id, created_at desc);

alter table public.ai_fund_notes enable row level security;

-- Fund positions are automation positions, tagged.
alter table public.trading_positions
  add column if not exists fund_id uuid references public.ai_funds(id) on delete set null;

alter table public.trading_positions drop constraint if exists trading_positions_origin_check;
alter table public.trading_positions
  add constraint trading_positions_origin_check check (origin in ('rule', 'order', 'fund'));

create unique index if not exists trading_positions_fund_coin_idx
  on public.trading_positions(fund_id, coin) where fund_id is not null and status in ('opening', 'open');
create index if not exists trading_positions_fund_idx
  on public.trading_positions(fund_id, opened_at desc) where fund_id is not null;

-- A fund's history is the ledger's events about it.
create index if not exists rails_ledger_subject_idx on public.rails_ledger(user_id, subject_id, seq desc);

-- ================== 0027_daily_briefing.sql ==================
-- ---------------------------------------------------------------------------
-- 0027 — The Daily Briefing: ten developments a day, and "And more".
--
-- Written once a day by its own route (lib/briefing/run.ts), called by the
-- schedule below just after 00:00 UTC — 08:00 in Beijing. Each item is one
-- development a source published — a newsroom's story, a DAO's vote, a hack
-- DefiLlama recorded — written by the model from that source's facts and
-- held to them, in English and Simplified Chinese, with the source linked.
-- "And more" (movers, stablecoin yields, signals) is computed by code at
-- publication and kept here, so a past day reads as it was.
--
-- `day` is the key, so a day is written once: a run inserts the row as
-- 'writing' to claim it and updates it to 'published'. A claim left behind
-- by a run that died is taken over after ten minutes, at most four times.
--
-- Anyone may read a published briefing; RLS on, no policies — the server
-- reads and writes with the service role.
-- ---------------------------------------------------------------------------

create table if not exists public.daily_briefings (
  day           date primary key,
  status        text not null default 'writing' check (status in ('writing', 'published')),
  attempts      integer not null default 1 check (attempts between 1 and 10),
  claimed_at    timestamptz not null default now(),
  published_at  timestamptz,
  -- [{ kind, ticker, assetId, headline, body, headlineZh, bodyZh, sources, facts, writtenBy }]
  items         jsonb not null default '[]'::jsonb,
  -- { gainers, losers, yields, signals }
  extras        jsonb not null default '{}'::jsonb,
  model         text,
  -- Sources that did not answer, and why a run stopped.
  notes         jsonb not null default '[]'::jsonb,
  created_at    timestamptz not null default now(),
  constraint daily_briefings_published_check check (status <> 'published' or published_at is not null)
);

create index if not exists daily_briefings_published_idx
  on public.daily_briefings(day desc) where status = 'published';

alter table public.daily_briefings enable row level security;

-- ---------------------------------------------------------------------------
-- The schedule. The briefing is written by its own route,
-- /api/briefing/run, not by the five-minute tick: the editor and the
-- translator can take minutes, and the tick's 300 seconds belong to trading.
-- Four calls in the first hour after 00:00 UTC — the first writes the day,
-- a later one takes over a run that died (lib/briefing/run.ts), the rest
-- find it published and return at once. Same vault secrets as 0013.
-- ---------------------------------------------------------------------------

create or replace function public.elyra_briefing_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  base   text;
  secret text;
begin
  select decrypted_secret into base   from vault.decrypted_secrets where name = 'elyra_api_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'elyra_cron_secret';
  if base is null or secret is null then
    return;
  end if;
  perform net.http_get(
    url := rtrim(base, '/') || '/api/briefing/run',
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret),
    timeout_milliseconds := 300000
  );
end;
$$;

revoke execute on function public.elyra_briefing_tick() from public, anon, authenticated;

select cron.schedule('elyra-briefing', '2,17,32,47 0 * * *', 'select public.elyra_briefing_tick()');

-- =================== 0028_trading_fills.sql ===================
-- ---------------------------------------------------------------------------
-- 0028 — How an order filled, partial closes, and exits moved by hand.
--
--   - expected_price: the mid when the entry was sent. Against entry_price,
--     the fill, it says what the order cost in slippage.
--   - original_size: the size the position opened at; `size` is what is
--     still open after partial closes.
--   - partial_closes: every partial close, in order —
--     [{ at, size, price, pnlUsd, reason }].
--   - realised_partial_usd: their result after fees, so far. A close of
--     what remains adds it to `realised_pnl_usd`, which is always the whole
--     position's result.
--
-- Additive: every column has a default or is nullable, and rows from before
-- read as positions that were never partly closed.
-- ---------------------------------------------------------------------------

alter table public.trading_positions
  add column if not exists expected_price numeric,
  add column if not exists original_size numeric,
  add column if not exists partial_closes jsonb not null default '[]'::jsonb,
  add column if not exists realised_partial_usd numeric not null default 0;

-- =================== 0029_copy_trading.sql ===================
-- ---------------------------------------------------------------------------
-- 0029 — Rule sets and copy trading.
--
--   - trading_rule_sets: a person's automation rules, grouped. A set can be
--     published, and then anyone can copy it; it is shown by the owner's
--     Arena handle, never by a wallet. `house` marks Elyra's own sets
--     (lib/copy/house.ts), written from code by `ensureHouse`.
--   - trading_rules.set_id: the set a rule belongs to, at most one.
--   - copy_follows: one person copying one set — their size per trade, a
--     leverage ceiling, paper or live, and how far past the leader's entry a
--     copy may still fill.
--   - trading_positions: set_id tags a rule's entry with its set at the
--     moment it entered, so a set's record is exactly the positions tagged
--     with it, as a fund's is (0025). A copy carries copy_id and the leader's
--     position (leader_position_id), and is unique on the pair: one leader
--     entry is copied once per follower, however many ticks overlap. A copy's
--     origin is 'copy'.
--
-- Same lockdown as the rest of the schema: RLS on with no policies, the
-- service-role client the only writer, every query filtered by user_id.
-- Additive and safe to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.trading_rule_sets (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  name         text not null check (char_length(name) between 2 and 40),
  description  text not null default '' check (char_length(description) <= 280),
  published    boolean not null default false,
  house        boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists trading_rule_sets_user_idx on public.trading_rule_sets(user_id);
create index if not exists trading_rule_sets_published_idx on public.trading_rule_sets(published) where published;

alter table public.trading_rule_sets enable row level security;

alter table public.trading_rules
  add column if not exists set_id uuid references public.trading_rule_sets(id) on delete set null;

create index if not exists trading_rules_set_idx on public.trading_rules(set_id) where set_id is not null;

create table if not exists public.copy_follows (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id) on delete cascade,
  set_id           uuid not null references public.trading_rule_sets(id) on delete cascade,
  size_usd         numeric not null check (size_usd >= 12 and size_usd <= 5000),
  max_leverage     integer not null check (max_leverage between 1 and 5),
  mode             text not null default 'paper' check (mode in ('paper', 'live')),
  max_drift_pct    numeric not null default 1 check (max_drift_pct > 0 and max_drift_pct <= 3),
  enabled          boolean not null default true,
  -- What the pass did last for this follow, in words, for its row.
  last_checked_at  timestamptz,
  last_note        text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, set_id)
);

create index if not exists copy_follows_set_idx on public.copy_follows(set_id) where enabled;

alter table public.copy_follows enable row level security;

alter table public.trading_positions
  add column if not exists set_id uuid references public.trading_rule_sets(id) on delete set null,
  add column if not exists copy_id uuid references public.copy_follows(id) on delete set null,
  add column if not exists leader_position_id uuid references public.trading_positions(id) on delete set null;

alter table public.trading_positions drop constraint if exists trading_positions_origin_check;
alter table public.trading_positions
  add constraint trading_positions_origin_check check (origin in ('rule', 'order', 'fund', 'copy'));

create index if not exists trading_positions_set_idx on public.trading_positions(set_id, opened_at desc) where set_id is not null;
create index if not exists trading_positions_leader_idx on public.trading_positions(leader_position_id) where leader_position_id is not null;
create unique index if not exists trading_positions_copy_once
  on public.trading_positions(copy_id, leader_position_id)
  where copy_id is not null and leader_position_id is not null;

-- ================= 0030_strategy_designs.sql =================
-- ---------------------------------------------------------------------------
-- 0030 — Strategy designs: the strategies a person designs in Elyra.
--
-- A design is rules as data (lib/strategies/spec.ts): entry and exit
-- conditions over a fixed set of indicators, and risk limits. It is checked
-- by `validateDesign` before it is stored and run by one interpreter
-- (lib/strategies/interpret.ts), whether the person wrote it, took it from
-- Elyra's library or Elyra's AI proposed it. `result` is the last backtest's
-- summary, kept beside it so the list shows how each one tested.
--
-- Nothing here trades: a design is tested on history, never sent to a
-- venue.
--
-- Same lockdown as the rest of the schema: RLS on with no policies, the
-- service-role client the only writer, every query filtered by user_id.
-- Additive; safe to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.strategy_designs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  name        text not null check (length(name) between 1 and 60),
  design      jsonb not null,
  source      text not null check (source in ('designer', 'library', 'ai')),
  result      jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists strategy_designs_user_idx on public.strategy_designs(user_id, updated_at desc);

alter table public.strategy_designs enable row level security;

-- =================== 0031_insider_watch.sql ===================
-- ---------------------------------------------------------------------------
-- 0031 — Insider watch: fresh Hyperliquid wallets whose first trade is big.
--
-- `insider_wallets` holds every account the scan (lib/insider/server.ts
-- `runInsiderScan`, on the five-minute tick) has judged, once: `flagged`
-- with its finding — first funding, first bet, the entry's place in the
-- past week's range — or `passed` with the reason. The address is the key,
-- so two overlapping scans write the same row. Everything in a finding is
-- read from Hyperliquid's public data; nothing here trades.
--
-- `insider_watches` is a person asking to be told: the smallest first bet
-- they want to hear about. The website's bell shows the wallets flagged
-- after `created_at` at or above it — on the website only; nothing is sent
-- to the app, push or Telegram.
--
-- `insider_scans` is the last scan, so the page can say when it last looked.
--
-- Same lockdown as the rest of the schema: RLS on with no policies, the
-- service-role client the only reader and writer. Additive; safe to run
-- twice.
-- ---------------------------------------------------------------------------

create table if not exists public.insider_wallets (
  address         text primary key check (address ~ '^0x[0-9a-f]{40}$'),
  status          text not null check (status in ('flagged', 'passed')),
  reason          text,
  first_trade_at  timestamptz,
  notional_usd    numeric,
  window_open     boolean not null default false,
  finding         jsonb,
  detected_at     timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists insider_wallets_flagged_idx on public.insider_wallets(status, first_trade_at desc);

create table if not exists public.insider_watches (
  user_id     uuid primary key references public.profiles(id) on delete cascade,
  min_usd     numeric not null check (min_usd >= 1000000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.insider_scans (
  id                text primary key,
  at                timestamptz not null,
  leaderboard_rows  integer not null default 0,
  candidates        integer not null default 0,
  checked           integer not null default 0,
  flagged           integer not null default 0,
  error             text
);

alter table public.insider_wallets enable row level security;
alter table public.insider_watches enable row level security;
alter table public.insider_scans enable row level security;

-- =================== 0032_paper_account.sql ===================
-- ---------------------------------------------------------------------------
-- 0032 — The paper account.
--
-- A person trades from two accounts side by side: Live, with the funds in
-- their own Hyperliquid account, and Paper, with virtual equity that never
-- touches their money. The Live / Paper switch in the header picks which one
-- orders go to (`active`).
--
-- The paper balance is never stored as a figure. It is `starting_usd` plus
-- the results of the account's paper positions opened since `started_at`,
-- read from trading_positions (lib/paper/funds.ts), so it cannot drift from
-- the trades it is made of. Claiming starts it at $100,000; a reset starts
-- it again from now. An AI fund's paper positions are the fund's own
-- capital (0025) and are not part of it.
--
-- Same lockdown as the rest of the schema: RLS on with no policies, the
-- service-role client the only writer. Additive and safe to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.paper_accounts (
  user_id       uuid primary key references public.profiles(id) on delete cascade,
  starting_usd  numeric not null default 100000 check (starting_usd > 0 and starting_usd <= 1000000),
  -- Paper positions opened from here on are this balance's.
  started_at    timestamptz not null default now(),
  -- The account orders go to: true is Paper, false is Live.
  active        boolean not null default false,
  resets        integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

alter table public.paper_accounts enable row level security;

-- ================== 0033_market_reports.sql ==================
-- ---------------------------------------------------------------------------
-- 0033 — Market reports: the deep research Elyra's agent writes about a
-- token, kept so the person can come back to it without asking again.
--
-- `facts` is what the `deep_research` tool gathered (lib/analysis/research.ts)
-- — price and market data, safety checks, sentiment, derivatives positioning
-- and technicals, each with its source — saved when the tool runs. `reply` is
-- the report the agent then wrote from those facts, attached when the reply
-- finishes; it stays null if the run ended before one was written.
--
-- Same lockdown as the rest of the schema: RLS on with no policies, the
-- service-role client the only writer, every query filtered by user_id.
-- Additive; safe to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.market_reports (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  subject     text not null check (length(subject) between 1 and 80),
  facts       jsonb not null,
  reply       text,
  created_at  timestamptz not null default now(),
  replied_at  timestamptz
);

create index if not exists market_reports_user_idx on public.market_reports(user_id, created_at desc);

alter table public.market_reports enable row level security;

-- ================ 0034_portfolio_tracking.sql ================
-- 0034 — Portfolio tracking: one close a day for every account, net of flows.
--
-- `portfolio_snapshots` (0004) is written only while someone has Elyra open,
-- so a line drawn from it has holes wherever the person did not look. This
-- table is the daily close, written by the server for every account with a
-- wallet whether or not they visited — what the Portfolio page's equity
-- curve, returns, drawdown and daily PnL calendar are built from.
--
-- Each row also carries the net of the deposits and withdrawals since the
-- previous row (lib/portfolio/flows.ts), measured between the two readings
-- rather than between midnights: the job reads equity a little after 00:00
-- UTC, and money that arrived in between belongs to the interval it moved
-- the equity in. `flows_complete` is false when a chain holding value could
-- not be read far enough back, or a transfer had no price — the page then
-- leaves the day out rather than counting a deposit as a gain.
--
-- Safe to run against a database that already has it.

create table if not exists public.portfolio_daily (
  user_id         uuid           not null references public.profiles(id) on delete cascade,
  -- The UTC day whose close this approximates (the reading is taken just after it).
  day             date           not null,
  recorded_at     timestamptz    not null default now(),
  -- Null when the read was partial — a venue failed — so the figure is not the account's value.
  equity_usd      numeric(20, 2),
  -- Net USD in (positive) or out since the previous row's reading. Null when unknown.
  flow_usd        numeric(20, 2),
  flows_complete  boolean        not null default false,
  -- What could not be read, written for a person.
  notes           text[]         not null default '{}',
  primary key (user_id, day)
);

create index if not exists portfolio_daily_user_day_idx
  on public.portfolio_daily (user_id, day desc);

-- RLS on with no policies: the service role writes and reads, scoped by
-- user_id in every query; no client role can touch it.
alter table public.portfolio_daily enable row level security;
revoke all on public.portfolio_daily from anon, authenticated;

-- ---------------------------------------------------------------------------
-- The schedule. Its own route, /api/portfolio/track, not a step of the
-- five-minute tick: reading every account takes minutes and the tick's 300
-- seconds belong to trading. Every ten minutes from 00:00 to 05:59 UTC, each
-- call records yesterday's close for the next batch of accounts that lack
-- one, and returns at once when none do. Same vault secrets as 0013.
-- ---------------------------------------------------------------------------

create or replace function public.elyra_portfolio_track_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  base   text;
  secret text;
begin
  select decrypted_secret into base   from vault.decrypted_secrets where name = 'elyra_api_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'elyra_cron_secret';
  if base is null or secret is null then
    return;
  end if;
  perform net.http_get(
    url := rtrim(base, '/') || '/api/portfolio/track',
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret),
    timeout_milliseconds := 300000
  );
end;
$$;

revoke execute on function public.elyra_portfolio_track_tick() from public, anon, authenticated;

select cron.schedule('elyra-portfolio-track', '*/10 0-5 * * *', 'select public.elyra_portfolio_track_tick()');

-- ======================= 0035_scout.sql =======================
-- ---------------------------------------------------------------------------
-- 0035 — Scout: link reads, smart-money auto-buys and Poly baskets.
--
-- scout_sources   one row per link read in the last day, shared by everyone
--                 who reads it: the claims Elyra's AI found in the source,
--                 each with its quote, graded by code on every read. Pasted
--                 text is never stored here — a person's paste stays in
--                 their own read.
-- scout_reads     a person's reads, each kept as it was when read.
-- scout_rules     auto-buy rules: a smart-money flow or an official listing
--                 announcement opens a market order through the chart
--                 ticket's own path (lib/autotrade/trade.ts). Paper unless
--                 the person chose live and the server is switched to live.
-- scout_fires     what each rule did, written BEFORE the order is sent and
--                 unique on (rule, signal), so a signal never trades twice.
-- poly_baskets    paper baskets of Polymarket outcomes. Elyra places no
-- poly_basket_legs  Polymarket orders; a leg's cost is the book walked for
--                 its stake, its value the bids walked for its shares.
--
-- Same lockdown as the rest of the schema: RLS on with no policies, the
-- service-role client the only writer, every query filtered by user_id.
-- Additive; safe to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.scout_sources (
  key           text primary key,
  kind          text not null check (kind in ('youtube', 'x', 'article')),
  url           text,
  title         text,
  author        text,
  published_at  timestamptz,
  tier          text not null check (tier in ('primary', 'newsroom', 'unverified')),
  party         text,
  text_origin   text not null check (text_origin in ('page', 'page_copy', 'post', 'transcript')),
  attention     jsonb not null default '[]'::jsonb,
  summary       text,
  claims        jsonb not null default '[]'::jsonb,
  dropped       integer not null default 0,
  model         text,
  read_at       timestamptz not null default now()
);

alter table public.scout_sources enable row level security;

create table if not exists public.scout_reads (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  source_key  text not null,
  view        jsonb not null,
  created_at  timestamptz not null default now()
);

create index if not exists scout_reads_user_idx on public.scout_reads(user_id, created_at desc);
alter table public.scout_reads enable row level security;

create table if not exists public.scout_rules (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id) on delete cascade,
  name             text not null check (length(name) between 1 and 40),
  trigger          text not null check (trigger in ('smart_money', 'listing')),
  side             text not null check (side in ('long', 'short', 'both')),
  coins            text[] not null default '{}',
  min_wallets      integer not null check (min_wallets between 3 and 10),
  size_usd         numeric not null check (size_usd > 0),
  leverage         integer not null check (leverage between 1 and 5),
  take_profit_pct  numeric not null check (take_profit_pct > 0),
  stop_loss_pct    numeric not null check (stop_loss_pct > 0),
  max_per_day      integer not null check (max_per_day between 1 and 5),
  mode             text not null default 'paper' check (mode in ('paper', 'live')),
  status           text not null default 'active' check (status in ('active', 'paused')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists scout_rules_user_idx on public.scout_rules(user_id);
create index if not exists scout_rules_active_idx on public.scout_rules(status) where status = 'active';
alter table public.scout_rules enable row level security;

create table if not exists public.scout_fires (
  id           uuid primary key default gen_random_uuid(),
  rule_id      uuid not null references public.scout_rules(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  signal_key   text not null,
  trigger      text not null check (trigger in ('smart_money', 'listing')),
  coin         text not null,
  side         text not null check (side in ('long', 'short')),
  outcome      text not null check (outcome in ('pending', 'opened', 'refused')),
  reason       text not null default '',
  position_id  uuid references public.trading_positions(id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (rule_id, signal_key)
);

create index if not exists scout_fires_user_idx on public.scout_fires(user_id, created_at desc);
alter table public.scout_fires enable row level security;

create table if not exists public.poly_baskets (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  name        text not null check (length(name) between 1 and 40),
  stake_usd   numeric not null check (stake_usd >= 10 and stake_usd <= 10000),
  created_at  timestamptz not null default now()
);

create index if not exists poly_baskets_user_idx on public.poly_baskets(user_id, created_at desc);
alter table public.poly_baskets enable row level security;

create table if not exists public.poly_basket_legs (
  id             uuid primary key default gen_random_uuid(),
  basket_id      uuid not null references public.poly_baskets(id) on delete cascade,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  condition_id   text not null,
  token_id       text not null,
  outcome        text not null,
  outcome_index  integer not null,
  question       text not null,
  slug           text,
  event_slug     text,
  cost_usd       numeric not null,
  shares         numeric not null,
  entry_price    numeric not null,
  -- 1 won, 0 lost, null while the market is open.
  settled        numeric check (settled in (0, 1)),
  settled_at     timestamptz,
  created_at     timestamptz not null default now(),
  unique (basket_id, token_id)
);

create index if not exists poly_basket_legs_user_idx on public.poly_basket_legs(user_id);
alter table public.poly_basket_legs enable row level security;

-- =================== 0036_arena_leagues.sql ===================
-- ---------------------------------------------------------------------------
-- Elyra Arena, launch: leagues (fantasy sport, played with markets) and the
-- ladders.
--
-- Points and paper only. Nothing here holds, moves or promises money: no
-- buy-ins, prizes, wagers, escrow or deposits (docs/ARENA_REAL_MONEY.md).
--
-- A league snake-drafts markets; once a market is picked, nobody else in the
-- league can hold it (`arena_league_picks` unique (league, market), and the
-- partial unique index on `arena_league_slots` for what is held now). The
-- draft is append-only. A roster slot records the first and last round it
-- counts for, so a lineup is read for any round without a snapshot — a move
-- made during round k counts from k + 1 (lib/arena/league.ts).
--
-- Rounds are scored on Hyperliquid's daily opens, cached once in
-- `arena_market_opens`: a daily bar's open never changes after 00:00 UTC.
--
-- The ladders read four columns kept on `arena_profiles`, refreshed from the
-- answers and the calls whenever either changes, and backfilled here.
--
-- Same lockdown as the rest of the schema: RLS on with no policies, the
-- service-role client the only writer, every query filtered by user_id or
-- by a league the user is in. Additive; safe to run twice.
-- ---------------------------------------------------------------------------

alter table public.arena_profiles add column if not exists puzzle_rating numeric;
alter table public.arena_profiles add column if not exists puzzle_played integer not null default 0;
alter table public.arena_profiles add column if not exists calls_settled integer not null default 0;
alter table public.arena_profiles add column if not exists calls_brier numeric;

update public.arena_profiles p
   set puzzle_rating = latest.rating_after,
       puzzle_played = latest.played
  from (
    select distinct on (user_id) user_id, rating_after, count(*) over (partition by user_id) as played
      from public.arena_puzzle_answers
     order by user_id, puzzle_date desc
  ) latest
 where latest.user_id = p.user_id;

update public.arena_profiles p
   set calls_settled = settled.calls,
       calls_brier = settled.brier
  from (
    select user_id, count(*) as calls, avg(brier) as brier
      from public.arena_calls
     where status in ('hit', 'miss')
     group by user_id
  ) settled
 where settled.user_id = p.user_id;

create table if not exists public.arena_leagues (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (char_length(name) between 1 and 40),
  invite_code      text not null unique,
  owner_id         uuid not null references public.profiles(id) on delete cascade,
  roster_size      integer not null check (roster_size between 3 and 6),
  rounds           integer not null check (rounds between 3 and 12),
  -- A round is a day or a week.
  round_days       integer not null check (round_days in (1, 7)),
  -- Two minutes (a live draft night), an hour, eight hours.
  pick_seconds     integer not null check (pick_seconds in (120, 3600, 28800)),
  status           text not null default 'forming' check (status in ('forming', 'drafting', 'active', 'done')),
  draft_started_at timestamptz,
  -- The first 00:00 UTC after the last pick.
  season_starts_at timestamptz,
  -- The last pick whose manager was told they are on the clock (slow drafts);
  -- -1 once every manager has been told the draft is done.
  notified_pick    integer,
  champion_id      uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now()
);
create index if not exists arena_leagues_live_idx on public.arena_leagues(status) where status in ('drafting', 'active');
alter table public.arena_leagues enable row level security;

create table if not exists public.arena_league_managers (
  league_id  uuid not null references public.arena_leagues(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  -- Dealt at random when the draft starts.
  draft_slot integer check (draft_slot between 0 and 9),
  joined_at  timestamptz not null default now(),
  primary key (league_id, user_id),
  unique (league_id, draft_slot)
);
create index if not exists arena_league_managers_user_idx on public.arena_league_managers(user_id);
alter table public.arena_league_managers enable row level security;

-- The draft itself. Append-only: one row per pick, one manager per market.
create table if not exists public.arena_league_picks (
  league_id uuid not null references public.arena_leagues(id) on delete cascade,
  pick      integer not null check (pick >= 0),
  user_id   uuid not null references public.profiles(id) on delete cascade,
  market    text not null,
  -- Made for the manager when their clock ran out.
  auto      boolean not null default false,
  picked_at timestamptz not null,
  primary key (league_id, pick),
  unique (league_id, market)
);
alter table public.arena_league_picks enable row level security;

-- Who holds what, and for which rounds it counts.
create table if not exists public.arena_league_slots (
  id         uuid primary key default gen_random_uuid(),
  league_id  uuid not null references public.arena_leagues(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  market     text not null,
  from_round integer not null check (from_round >= 1),
  -- The last round it counts for; null while still held.
  to_round   integer check (to_round >= 0),
  via        text not null check (via in ('draft', 'free_agent')),
  created_at timestamptz not null default now()
);
create unique index if not exists arena_league_slots_held_idx on public.arena_league_slots(league_id, market) where to_round is null;
create index if not exists arena_league_slots_league_idx on public.arena_league_slots(league_id);
alter table public.arena_league_slots enable row level security;

create table if not exists public.arena_league_matchups (
  league_id  uuid not null references public.arena_leagues(id) on delete cascade,
  round      integer not null check (round >= 1),
  home_id    uuid not null references public.profiles(id) on delete cascade,
  -- Null is a bye.
  away_id    uuid references public.profiles(id) on delete cascade,
  home_pct   numeric,
  away_pct   numeric,
  result     text check (result in ('home', 'away', 'tie', 'void')),
  -- Each market's move the result was computed from.
  facts      jsonb,
  settled_at timestamptz,
  primary key (league_id, round, home_id)
);
alter table public.arena_league_matchups enable row level security;

-- The commentator's recap of a settled round, written from computed facts.
create table if not exists public.arena_league_recaps (
  league_id  uuid not null references public.arena_leagues(id) on delete cascade,
  round      integer not null,
  text       text not null,
  model      text not null,
  facts      jsonb not null,
  created_at timestamptz not null default now(),
  primary key (league_id, round)
);
alter table public.arena_league_recaps enable row level security;

-- Hyperliquid's daily open for a market, cached: it never changes once the day starts.
create table if not exists public.arena_market_opens (
  market     text not null,
  day        date not null,
  open       numeric not null check (open > 0),
  created_at timestamptz not null default now(),
  primary key (market, day)
);
alter table public.arena_market_opens enable row level security;

-- ---------------------------------------------------------------------------
-- Three writes that must each happen whole, so they are functions.
--
-- Joining and dealing the draft both lock the league's row: a join cannot
-- land while the slots are being dealt, nor take a league past capacity.
-- A pick is written with its roster slot or not at all, so a drafted market
-- is never missing from its manager's roster. Service role only.
-- ---------------------------------------------------------------------------

create or replace function public.arena_league_join(p_league uuid, p_user uuid, p_capacity int)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  select status into v_status from public.arena_leagues where id = p_league for update;
  if not found then
    return 'missing';
  end if;
  if exists (select 1 from public.arena_league_managers where league_id = p_league and user_id = p_user) then
    return 'member';
  end if;
  if v_status <> 'forming' then
    return 'closed';
  end if;
  if (select count(*) from public.arena_league_managers where league_id = p_league) >= p_capacity then
    return 'full';
  end if;
  insert into public.arena_league_managers (league_id, user_id, draft_slot, joined_at)
  values (p_league, p_user, null, now());
  return 'joined';
end;
$$;

revoke all on function public.arena_league_join(uuid, uuid, int) from public, anon, authenticated;
grant execute on function public.arena_league_join(uuid, uuid, int) to service_role;

-- Deals the draft slots in the order given and starts the clock. The order
-- must name exactly the managers there are now, each once; if someone joined
-- or left since it was drawn, nothing changes and the caller draws again.
create or replace function public.arena_league_start(p_league uuid, p_owner uuid, p_order uuid[], p_at timestamptz)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_league public.arena_leagues%rowtype;
  v_size   int := coalesce(array_length(p_order, 1), 0);
begin
  select * into v_league from public.arena_leagues where id = p_league for update;
  if not found then
    return 'missing';
  end if;
  if v_league.owner_id <> p_owner then
    return 'not_owner';
  end if;
  if v_league.status <> 'forming' then
    return 'started';
  end if;
  if (select count(*) from public.arena_league_managers where league_id = p_league) <> v_size
     or (select count(distinct entry) from unnest(p_order) as entry) <> v_size
     or exists (select 1 from public.arena_league_managers m where m.league_id = p_league and not (m.user_id = any (p_order))) then
    return 'changed';
  end if;
  update public.arena_league_managers set draft_slot = null where league_id = p_league;
  update public.arena_league_managers m set draft_slot = array_position(p_order, m.user_id) - 1 where m.league_id = p_league;
  update public.arena_leagues set status = 'drafting', draft_started_at = p_at where id = p_league;
  return 'ok';
end;
$$;

revoke all on function public.arena_league_start(uuid, uuid, uuid[], timestamptz) from public, anon, authenticated;
grant execute on function public.arena_league_start(uuid, uuid, uuid[], timestamptz) to service_role;

-- One pick and the roster slot it fills, together. Returns the slot's id, or
-- null when the draft is not under way or someone made this pick, or took
-- this market, first — in which case neither row is kept.
create or replace function public.arena_league_pick(p_league uuid, p_pick int, p_user uuid, p_market text, p_auto boolean, p_at timestamptz)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slot uuid;
begin
  perform 1 from public.arena_leagues where id = p_league and status = 'drafting' for share;
  if not found then
    return null;
  end if;
  insert into public.arena_league_picks (league_id, pick, user_id, market, auto, picked_at)
  values (p_league, p_pick, p_user, p_market, p_auto, p_at);
  insert into public.arena_league_slots (league_id, user_id, market, from_round, to_round, via)
  values (p_league, p_user, p_market, 1, null, 'draft')
  returning id into v_slot;
  return v_slot;
exception when unique_violation then
  return null;
end;
$$;

revoke all on function public.arena_league_pick(uuid, int, uuid, text, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.arena_league_pick(uuid, int, uuid, text, boolean, timestamptz) to service_role;

-- ======================= 0037_desk.sql =======================
-- ---------------------------------------------------------------------------
-- The Desk: a committee of AI models from different labs that forecasts one
-- market question together, by a fixed procedure, and is scored on it.
--
-- Words only. Nothing here holds, moves or places money; the Desk's only
-- output is a probability, a memo and a record. Each run's question is one
-- the world settles — "{market} closes above its price now at {time}" — on
-- Hyperliquid's one-minute close, so every forecast is scored with the Brier
-- score: each member's before and after review, and the Desk's pooled vote.
-- `desk_seat_stats` accumulates those scores per seat and model; the next
-- vote's weights are read from it (lib/desk/protocol.ts).
--
-- Same lockdown as the rest of the schema: RLS on with no policies, the
-- service-role client the only writer, runs read only by their owner.
-- Additive; safe to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.desk_runs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  market        text not null,
  horizon       text not null check (horizon in ('4h', '24h', '7d')),
  -- The mid when the desk convened; the statement is "closes above" it.
  start_price   numeric not null check (start_price > 0),
  resolves_at   timestamptz not null,
  statement     text not null,
  -- The convener's note, if any; shown to the members as data.
  note          text check (note is null or char_length(note) <= 280),
  stage         text not null default 'facts' check (stage in ('facts', 'brief', 'independent', 'review', 'vote', 'memo', 'done', 'failed')),
  facts         jsonb not null default '[]'::jsonb,
  assignments   jsonb not null default '{}'::jsonb,
  weights       jsonb not null default '{}'::jsonb,
  p_independent numeric,
  p_final       numeric,
  spread        numeric,
  memo          text,
  memo_model    text,
  dissent       jsonb,
  status        text not null default 'open' check (status in ('open', 'up', 'down', 'void')),
  settled_price numeric,
  settled_at    timestamptz,
  error         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists desk_runs_user_idx on public.desk_runs(user_id, created_at desc);
create index if not exists desk_runs_open_idx on public.desk_runs(resolves_at) where status = 'open' and stage = 'done';
alter table public.desk_runs enable row level security;

-- One member's answer in one round.
create table if not exists public.desk_turns (
  run_id     uuid not null references public.desk_runs(id) on delete cascade,
  seat       text not null,
  round      text not null check (round in ('independent', 'review')),
  provider   text not null,
  model      text not null,
  p          integer check (p between 1 and 99),
  thesis     text not null default '',
  note       text not null default '',
  changed    boolean,
  -- Cited a figure not on the fact sheet: reasoning withheld, vote kept.
  flagged    boolean not null default false,
  error      text,
  latency_ms integer,
  tokens_in  integer,
  tokens_out integer,
  brier      numeric,
  created_at timestamptz not null default now(),
  primary key (run_id, seat, round)
);
alter table public.desk_turns enable row level security;

-- Each seat's track record, per model; seat 'desk' is the pooled vote.
create table if not exists public.desk_seat_stats (
  seat                  text not null,
  model                 text not null,
  settled               integer not null default 0,
  brier_sum             numeric not null default 0,
  independent_brier_sum numeric not null default 0,
  updated_at            timestamptz not null default now(),
  primary key (seat, model)
);
alter table public.desk_seat_stats enable row level security;

-- =============== 0038_exit_watch_snapshots.sql ===============
-- ---------------------------------------------------------------------------
-- 0038 — Exit Watch snapshots: exit checks a person chose to keep, so the
-- same position can be compared check against check over time.
--
-- `result` is the whole exit check exactly as the server computed it
-- (lib/exitWatch/types.ts, ExitCheck): the checked time, the mint, the
-- CoinGecko benchmark, every exact input amount in base units, every
-- Jupiter quote outcome, and the top pools with their reported reserves
-- and any recorded liquidity events. Nothing in it was written by a
-- browser: the check route seals each result it sends to a signed-in
-- person (lib/exitWatch/seal.ts), and the save route stores only a result
-- whose seal is the server's own, for that account, over those exact
-- contents. `result_sha256` is the SHA-256 of the result's canonical JSON
-- — what the seal covered — and is unique per account, so saving the same
-- check twice keeps one row. The columns beside it are copied from the
-- verified result by the server, for matching and ordering only.
--
-- A public sample run while signed out is never sealed, so it can never be
-- stored: only an account's own saves are here.
--
-- Same lockdown as the rest of the schema: RLS on with no policies, the
-- service-role client the only reader and writer, every query filtered by
-- user_id. Additive; safe to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.exit_watch_snapshots (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id) on delete cascade,
  chain            text not null default 'solana' check (chain in ('solana')),
  mint             text not null check (mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  native           boolean not null default false,
  kind             text not null check (kind in ('holding', 'sample')),
  sample_id        text check (sample_id is null or length(sample_id) between 1 and 40),
  output_mint      text not null check (output_mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  output_decimals  smallint not null check (output_decimals between 0 and 18),
  checked_at       timestamptz not null,
  tolerance_bps    text not null check (tolerance_bps ~ '^[0-9]+(\.[0-9]+)?$'),
  result           jsonb not null,
  result_sha256    text not null check (result_sha256 ~ '^[0-9a-f]{64}$'),
  created_at       timestamptz not null default now(),
  constraint exit_watch_snapshots_sample_named check ((kind = 'sample') = (sample_id is not null)),
  constraint exit_watch_snapshots_once unique (user_id, result_sha256)
);

-- History reads one position's checks, newest first: same account, chain,
-- mint and output.
create index if not exists exit_watch_snapshots_position_idx
  on public.exit_watch_snapshots(user_id, chain, mint, output_mint, checked_at desc);

alter table public.exit_watch_snapshots enable row level security;

-- ================= 0039_exit_watch_alerts.sql =================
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

-- ================= 0040_exit_watch_sales.sql =================
-- ---------------------------------------------------------------------------
-- 0040 — Exit Watch sales: the record that ties a size chosen in an exit
-- check to the order the person approved in Elyra's swap dialog and the
-- transaction they signed. It is what a receipt is later verified against.
-- Nothing here trades: the swap is the existing guarded path
-- (/api/swap/build, the wallet's signature, /api/swap/submit), and these
-- rows only record it.
--
-- exit_watch_selections — one row per "Review swap" pressed on a check.
--   * Written by the server from a check it computed and sealed for this
--     account (lib/exitWatch/seal.ts), never from a browser's figures:
--     `check_digest` is the SHA-256 of that check, and the step, its
--     indicative Jupiter quote and the CoinGecko reference are copied from
--     it as they were.
--   * `owner` is the session's Solana wallet, and `balance` what one swap
--     from it could spend when the size was chosen (read from the chain).
--   * `expires_at` is the check's time plus the seal's 30 minutes: past it,
--     no new order may be linked to the selection.
--   * Immutable: a trigger refuses every update.
--
-- exit_watch_orders — one row per executable order built for a selection.
--   * Written by /api/swap/build when it hands the wallet bytes to sign, from
--     the wallet-specific Jupiter order it built: the input (held equal to
--     the selection's amount), expected and minimum output, slippage, price
--     impact, Jupiter's fee and the network fees it priced, the route, its
--     request id, the time it was quoted, and the SHA-256 of the unsigned
--     transaction message. `benchmark` is CoinGecko's price read at that
--     moment, for comparing the order with the reference at review time.
--   * The dialog re-quotes before signing, so a selection can have several
--     orders; the one whose request id is submitted is the one approved.
--   * /api/swap/submit claims an order by compare-and-set from `previewed`
--     to `submitting`, recording the signature read from the signed bytes
--     BEFORE they are sent, so a transaction that lands is never without its
--     signature even if the answer is lost. Then `submitted` or `failed`, as
--     Jupiter answered. Only a fresh order (`expires_at`) is claimed.
--   * At most one order per selection is `submitting` or `submitted`
--     (exit_watch_orders_one_sale), and a signature belongs to one order.
--   * Immutable apart from that: a trigger refuses any change to the order
--     as quoted, a signature or submission once written, and any status
--     change other than previewed → submitting → submitted | failed.
--
-- Same lockdown as the rest of the schema: RLS on with no policies, the
-- service-role client the only reader and writer, every query filtered by
-- user_id. An account's rows go with it (on delete cascade). Additive; safe
-- to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.exit_watch_selections (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id) on delete cascade,
  chain            text not null default 'solana' check (chain in ('solana')),
  owner            text not null check (owner ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  mint             text not null check (mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  native           boolean not null default false,
  symbol           text check (symbol is null or char_length(symbol) <= 32),
  verified         boolean not null default false,
  input_decimals   smallint not null check (input_decimals between 0 and 18),
  output_mint      text not null check (output_mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  output_decimals  smallint not null check (output_decimals between 0 and 18),
  -- The exact size, in the token's base units, as text (PostgREST would
  -- round a numeric into a JSON number).
  amount           text not null check (amount ~ '^[1-9][0-9]{0,38}$'),
  -- The shares of the position this size stood for in the check, e.g. [25].
  percents         jsonb not null check (jsonb_typeof(percents) = 'array'),
  check_digest     text not null check (check_digest ~ '^[0-9a-f]{64}$'),
  checked_at       timestamptz not null,
  tolerance_bps    text not null check (char_length(tolerance_bps) <= 32),
  -- CoinGecko's reference as the check used it: status, token and USDC
  -- prices with their basis and observation times.
  reference        jsonb not null,
  -- The check's indicative Jupiter quote for this size (no wallet named).
  indicative       jsonb not null,
  reference_usd    text check (reference_usd is null or char_length(reference_usd) <= 64),
  quoted_usd       text check (quoted_usd is null or char_length(quoted_usd) <= 64),
  shortfall_bps    text check (shortfall_bps is null or char_length(shortfall_bps) <= 64),
  within_tolerance boolean,
  balance          text not null check (balance ~ '^[0-9]{1,39}$'),
  balance_at       timestamptz not null,
  expires_at       timestamptz not null,
  created_at       timestamptz not null default now()
);

create index if not exists exit_watch_selections_user
  on public.exit_watch_selections (user_id, created_at desc);

alter table public.exit_watch_selections enable row level security;

create or replace function public.exit_watch_selections_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'An Exit Watch selection is a record and cannot be changed.'
    using errcode = '55000';
end;
$$;

drop trigger if exists exit_watch_selections_immutable on public.exit_watch_selections;
create trigger exit_watch_selections_immutable
  before update on public.exit_watch_selections
  for each row execute function public.exit_watch_selections_immutable();

create table if not exists public.exit_watch_orders (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.profiles(id) on delete cascade,
  selection_id       uuid not null references public.exit_watch_selections(id) on delete cascade,
  -- The wallet Jupiter built the order for: the session's, and the
  -- selection's owner.
  owner              text not null check (owner ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  input_mint         text not null check (input_mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  output_mint        text not null check (output_mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  in_amount          text not null check (in_amount ~ '^[1-9][0-9]{0,38}$'),
  out_amount         text not null check (out_amount ~ '^[0-9]{1,39}$'),
  min_out_amount     text check (min_out_amount is null or min_out_amount ~ '^[0-9]{1,39}$'),
  slippage_bps       integer check (slippage_bps is null or slippage_bps between 0 and 10000),
  price_impact_pct   text check (price_impact_pct is null or char_length(price_impact_pct) <= 64),
  fee_bps            integer check (fee_bps is null or fee_bps between 0 and 10000),
  fee_mint           text check (fee_mint is null or fee_mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  router             text check (router is null or char_length(router) <= 64),
  route_labels       jsonb not null default '[]'::jsonb check (jsonb_typeof(route_labels) = 'array'),
  -- Network fees as Jupiter priced them for this wallet, in lamports; null
  -- when it priced none. Never inside out_amount.
  network_fees       jsonb,
  request_id         text not null check (char_length(request_id) between 1 and 200),
  quoted_at          timestamptz not null,
  expires_at         timestamptz not null,
  transaction_digest text not null check (transaction_digest ~ '^[0-9a-f]{64}$'),
  -- CoinGecko's reference read when the order was built (null when it
  -- could not be read; the order stands without it).
  benchmark          jsonb,
  status             text not null default 'previewed'
                       check (status in ('previewed', 'submitting', 'submitted', 'failed')),
  signature          text check (signature is null or signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,90}$'),
  submitted_at       timestamptz,
  -- SHA-256 of the signed transaction's message, and whether it is the
  -- message that was built (a wallet that adds an instruction changes it).
  submitted_digest   text check (submitted_digest is null or submitted_digest ~ '^[0-9a-f]{64}$'),
  same_transaction   boolean,
  outcome_at         timestamptz,
  submit_error       text check (submit_error is null or char_length(submit_error) <= 300),
  created_at         timestamptz not null default now(),
  constraint exit_watch_orders_request unique (request_id),
  constraint exit_watch_orders_signature unique (signature),
  -- Every order past `previewed` carries the signature it was sent with.
  constraint exit_watch_orders_signed check ((status = 'previewed') = (signature is null))
);

-- One sale per selection: at most one order in flight or landed.
create unique index if not exists exit_watch_orders_one_sale
  on public.exit_watch_orders (selection_id)
  where status in ('submitting', 'submitted');

create index if not exists exit_watch_orders_user
  on public.exit_watch_orders (user_id, created_at desc);

alter table public.exit_watch_orders enable row level security;

create or replace function public.exit_watch_orders_guard()
returns trigger
language plpgsql
as $$
begin
  if (new.id, new.user_id, new.selection_id, new.owner, new.input_mint, new.output_mint,
      new.in_amount, new.out_amount, new.min_out_amount, new.slippage_bps, new.price_impact_pct,
      new.fee_bps, new.fee_mint, new.router, new.route_labels, new.network_fees, new.request_id,
      new.quoted_at, new.expires_at, new.transaction_digest, new.benchmark, new.created_at)
     is distinct from
     (old.id, old.user_id, old.selection_id, old.owner, old.input_mint, old.output_mint,
      old.in_amount, old.out_amount, old.min_out_amount, old.slippage_bps, old.price_impact_pct,
      old.fee_bps, old.fee_mint, old.router, old.route_labels, old.network_fees, old.request_id,
      old.quoted_at, old.expires_at, old.transaction_digest, old.benchmark, old.created_at) then
    raise exception 'An Exit Watch order is recorded as it was quoted and cannot be changed.'
      using errcode = '55000';
  end if;
  if old.signature is not null and new.signature is distinct from old.signature
     or old.submitted_at is not null and new.submitted_at is distinct from old.submitted_at
     or old.submitted_digest is not null and new.submitted_digest is distinct from old.submitted_digest
     or old.same_transaction is not null and new.same_transaction is distinct from old.same_transaction
     or old.outcome_at is not null and new.outcome_at is distinct from old.outcome_at
     or old.submit_error is not null and new.submit_error is distinct from old.submit_error then
    raise exception 'An Exit Watch order''s submission is recorded once.'
      using errcode = '55000';
  end if;
  if new.status is distinct from old.status
     and not (old.status = 'previewed' and new.status = 'submitting')
     and not (old.status = 'submitting' and new.status in ('submitted', 'failed')) then
    raise exception 'An Exit Watch order cannot go from % to %.', old.status, new.status
      using errcode = '55000';
  end if;
  return new;
end;
$$;

drop trigger if exists exit_watch_orders_guard on public.exit_watch_orders;
create trigger exit_watch_orders_guard
  before update on public.exit_watch_orders
  for each row execute function public.exit_watch_orders_guard();

-- ================ 0041_exit_watch_receipts.sql ================
-- ---------------------------------------------------------------------------
-- 0041 — Exit Watch execution receipts: what a sale started from Exit Watch
-- actually did on-chain, checked against the order the person approved
-- (exit_watch_orders, 0040). Nothing here trades; the receipt only reads the
-- chain and records what it found.
--
-- exit_watch_receipts — at most one per order, and one per signature.
--   * Written by the server (lib/exitWatch/receiptServer.ts) from the
--     Solana node's own record of the order's signature — never from a
--     browser's figures. The signature is the one /api/swap/submit read from
--     the signed bytes before sending them (exit_watch_orders.signature).
--   * Only a settled outcome is written; "pending" (not on-chain yet) is not
--     a row. Once written a receipt is a record: a trigger refuses every
--     update, and a later check of the same order reads it back instead of
--     asking the chain again. Two checks racing write one row
--     (exit_watch_receipts_order, exit_watch_receipts_signature).
--   * status:
--       verified    — the landed transaction is byte-for-byte the order
--                     Elyra built (`transaction_digest` equals the order's),
--                     it succeeded, the order's wallet signed and paid for
--                     it, it took exactly the order's input from that wallet
--                     and paid it canonical USDC, and nothing else of the
--                     wallet's moved;
--       failed      — it landed and failed (`onchain_error`), or it never
--                     landed before its blockhash could no longer be valid;
--       rejected    — the chain's transaction is not this order: another
--                     transaction, another signer, another token, another
--                     size, or no USDC to the wallet;
--       unsupported — it is this order and it succeeded, but its movements
--                     cannot be stated exactly as an exact-input sale (other
--                     tokens moved, or SOL that fees and deposits do not
--                     account for). The movements are kept for the record.
--   * Amounts are base units as text; `rent_lamports` and
--     `other_sol_lamports` are signed (the wallet's token-account deposits,
--     and SOL beyond the fee and deposits), kept apart from the USDC.
--
-- Same lockdown as the rest of the schema: RLS on with no policies, the
-- service-role client the only reader and writer, every query filtered by
-- user_id. An account's rows go with it (on delete cascade). Additive; safe
-- to run twice.
-- ---------------------------------------------------------------------------

create table if not exists public.exit_watch_receipts (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles(id) on delete cascade,
  order_id            uuid not null references public.exit_watch_orders(id) on delete cascade,
  selection_id        uuid not null references public.exit_watch_selections(id) on delete cascade,
  signature           text not null check (signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,90}$'),
  owner               text not null check (owner ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  status              text not null check (status in ('verified', 'failed', 'rejected', 'unsupported')),
  -- Why, for anything but verified: a fixed code the page words.
  code                text check (code is null or code ~ '^[a-z_]{1,40}$'),
  input_mint          text not null check (input_mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  output_mint         text not null check (output_mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  -- What left the wallet of the order's input, and the USDC that arrived.
  input_debit         text check (input_debit is null or input_debit ~ '^[0-9]{1,39}$'),
  output_credit       text check (output_credit is null or output_credit ~ '^[0-9]{1,39}$'),
  -- The transaction fee the wallet paid, from the node's record.
  fee_lamports        text check (fee_lamports is null or fee_lamports ~ '^[0-9]{1,20}$'),
  rent_lamports       text check (rent_lamports is null or rent_lamports ~ '^-?[0-9]{1,20}$'),
  other_sol_lamports  text check (other_sol_lamports is null or other_sol_lamports ~ '^-?[0-9]{1,20}$'),
  -- Every net token change of the wallet in the transaction: mint, decimals, signed delta.
  movements           jsonb not null default '[]'::jsonb check (jsonb_typeof(movements) = 'array'),
  onchain_error       jsonb,
  -- SHA-256 of the landed transaction's message, hex.
  transaction_digest  text check (transaction_digest is null or transaction_digest ~ '^[0-9a-f]{64}$'),
  slot                bigint check (slot is null or slot >= 0),
  block_time          timestamptz,
  checked_at          timestamptz not null,
  created_at          timestamptz not null default now(),
  constraint exit_watch_receipts_order unique (order_id),
  constraint exit_watch_receipts_signature unique (signature),
  constraint exit_watch_receipts_code check ((status = 'verified') = (code is null)),
  constraint exit_watch_receipts_verified check (
    status <> 'verified'
    or (input_debit is not null and output_credit is not null and fee_lamports is not null
        and transaction_digest is not null and slot is not null)
  )
);

create index if not exists exit_watch_receipts_user
  on public.exit_watch_receipts (user_id, created_at desc);

alter table public.exit_watch_receipts enable row level security;

create or replace function public.exit_watch_receipts_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'An Exit Watch receipt is a record and cannot be changed.'
    using errcode = '55000';
end;
$$;

drop trigger if exists exit_watch_receipts_immutable on public.exit_watch_receipts;
create trigger exit_watch_receipts_immutable
  before update on public.exit_watch_receipts
  for each row execute function public.exit_watch_receipts_immutable();

