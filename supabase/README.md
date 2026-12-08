# The database

One Supabase project serves the website and the Android app. Authentication
is Privy, so `auth.uid()` is never set and RLS is not what protects rows:
every table has RLS enabled with **no policies**. Only the server's
service-role client reads or writes, and every query filters by `user_id`.

## Applying migrations

Run the files in `migrations/` in order. Each one is idempotent, so running
it twice changes nothing.

- **SQL editor:** paste a file into
  https://supabase.com/dashboard/project/qbsruodfkjinhzgcohla/sql/new and
  click Run.
- **Supabase CLI:** `supabase link --project-ref qbsruodfkjinhzgcohla`, then
  `supabase db push`.
- **A fresh database:** paste `migrations/_apply_all.sql`, which is every
  migration in order. Rebuild it with `pnpm supabase:bundle`. That script
  needs the sibling `elyra-signals` repo; without it, append the new file to
  the bundle by hand in the same format.

`0013_delivery_schedule.sql` needs pg_cron, pg_net and Vault, which every
Supabase plan has. See [SCHEDULER.md](SCHEDULER.md) for its one-time setup.

## Tables

### Accounts

| Table | Purpose |
|---|---|
| `profiles` | One row per Privy account. The internal `id` every other table keys on, plus cached wallet addresses. |
| `exchange_accounts` | Read-only exchange connections. Credentials are AES-256-GCM encrypted with `CREDENTIALS_ENC_KEY`. |
| `watchlist` | A person's symbols, in `position` order. The app's watchlist; the agent and large-move alerts read it. |

### Telegram (website only)

| Table | Purpose |
|---|---|
| `telegram_links` | Which Telegram chat belongs to which account. |
| `telegram_link_codes` | Short-lived codes that link a chat. |
| `telegram_updates` | Telegram update ids already handled, so a retry never runs twice. |

### The assistant

| Table | Purpose |
|---|---|
| `conversations` | Agent chat threads. |
| `messages` | Agent chat messages. |
| `agent_runs` | One row per model run, for usage and fallbacks. |
| `usage_counters` | Per-account daily caps on model runs. |
| `personalized_memories` | Preferences Capital Intelligence saved, such as a concentration limit. |
| `personalized_conversations` | Capital Intelligence threads. |
| `personalized_messages` | Capital Intelligence messages. |

### Market and portfolio

| Table | Purpose |
|---|---|
| `market_cache` | Short-lived market data cache, used when Upstash is not configured. |
| `smart_money_findings` | Smart-money observations from the signals engine. |
| `portfolio_snapshots` | Portfolio values over time, for the 7-day line. |
| `exit_watch_snapshots` | Exit checks a person saved, exactly as the server computed and sealed them (`lib/exitWatch/seal.ts`), for Exit Watch's history. Unique per account on the result's SHA-256. |
| `exit_watch_rules` | Watched sizes (0039): one holding, an exact input amount in base units and a maximum shortfall. Holds the previous valid reading, the last attempt and the wallet's last balance; the tick claims a due rule by compare-and-set on `revision` (`lib/exitWatch/watchRunner.ts`). Unique per account on mint, output and amount. |
| `exit_watch_notices` | One row per crossing of a watched size, unique on (`rule_id`, `crossing`), with the evidence it fired on and the route to the position. The website's bell reads it; Telegram, the app's inbox and push are sent from the same row. |
| `exit_watch_selections` | "Review swap" on a check's row (0040): the exact size, the check's SHA-256, its indicative quote and CoinGecko reference, the session's wallet and its balance then. Written only from a check the server sealed for the account. Immutable (a trigger refuses updates). |
| `exit_watch_orders` | The wallet order `/api/swap/build` built for a selection (0040): input, expected and minimum output, slippage, fees, route, request id, quote time, the unsigned message's SHA-256 and CoinGecko's price then. `/api/swap/submit` moves it previewed → submitting (signature written before sending) → submitted or failed, once; a trigger refuses any other change. Unique on request id and signature; one order in flight or landed per selection. |
| `exit_watch_receipts` | A sale's settled on-chain outcome (0041): verified, failed, rejected or unsupported with its reason, the input debited and USDC credited in base units, the network fee, account deposits and other SOL paid in lamports, the wallet's token movements, the slot and block time. Only ever for the order's own signature, judged by `lib/exitWatch/receipt.ts`. Immutable (a trigger refuses updates); unique on order and on signature, so a later look or a race reads the first one back. |

### Referrals

| Table | Purpose |
|---|---|
| `points_ledger` | Points awarded, append-only. |
| `referrals` | Who referred whom, bound once at sign-up (first touch). |
| `referral_pools` | Pool bonuses as referrals activate. |

### Actions and notifications

| Table | Purpose |
|---|---|
| `prepared_actions` | Actions awaiting review, from `web`, `telegram`, `app` or `agent`. Confirmed only with an on-chain-verified `confirmed_signature`. |
| `telegram_notification_preferences` | Notification opt-ins. The name predates the app; the rows apply to **every** channel, push and the inbox included. |
| `telegram_notifications_sent` | One claim per notification event, so overlapping runs never send twice. Like preferences, it covers every channel. |
| `price_alerts` | Price alert rules. They tell, never trade. |
| `push_devices` | The app's registered phones (Expo push tokens). One account per token at a time. |
| `notifications` | The app's inbox. Every notification the app is sent lands here, whether or not the push arrives. |

### Prediction markets and research

| Table | Purpose |
|---|---|
| `prediction_probability_marks` | Probability readings, for move alerts. |
| `prediction_signals` | Generated prediction-market signals and their outcomes (an audit record). |
| `prediction_book_snapshots` | Order-book features recorded forward. |
| `prediction_alert_rules` | Prediction-market alert rules. |
| `prediction_watchlist` | Watched prediction markets. |
| `research_reports` | Research reports and their PDFs (in private storage). |
| `backtest_results` | Backtest runs and results. |
