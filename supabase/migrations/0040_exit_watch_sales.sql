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
