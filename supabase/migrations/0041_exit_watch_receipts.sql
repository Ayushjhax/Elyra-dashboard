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
