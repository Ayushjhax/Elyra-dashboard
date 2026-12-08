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
