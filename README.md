# Elyra

[![CI](https://github.com/Ayushjhax/Elyra-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/Ayushjhax/Elyra-dashboard/actions/workflows/ci.yml)

An agentic crypto trading terminal, on the web and on Android.

Elyra is one product with two clients and one backend:

- **The website** (`getelyra.xyz`, served from `try.getelyra.xyz` and
  `api.getelyra.xyz`) — a Next.js trading workspace: a live chart, the
  account's own ledger across seven networks, trading automation and copy
  trading on Hyperliquid, research and market intelligence, the Arena and the
  Desk, and **Ask Elyra**, the agent, in a column beside the chart. It speaks
  English and Simplified Chinese, and also runs the Telegram bot.
- **The Android app** (`mobile/`) — an Expo app published on the Solana dApp
  Store as **Elyra** (`xyz.getelyra.app`). It talks only to the website's API
  (`https://api.getelyra.xyz`), so a person has the same login, embedded
  wallet, alerts, conversations, referrals and connections on both.

Both share the same Supabase database, the same Privy app, the same agent and
the same pure modules in `lib/` — one source of truth for every rule.

## Contents

- [At a glance](#at-a-glance)
- [What's new](#whats-new)
- [Exit Watch](#exit-watch)
- [What Elyra will and will not do](#what-elyra-will-and-will-not-do)
- [Features](#features)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [The repository](#the-repository)
- [Getting started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Running the website and the API](#running-the-website-and-the-api)
  - [Environment variables](#environment-variables)
  - [The database](#the-database)
  - [Notifications every five minutes](#notifications-every-five-minutes)
  - [Telegram (website only)](#telegram-website-only)
  - [Running the Android app](#running-the-android-app)
- [Scripts](#scripts)
- [Checks, tests and CI](#checks-tests-and-ci)
- [The website](#the-website)
- [The API](#the-api)
  - [Prices of record](#prices-of-record)
- [The agent](#the-agent)
- [The Android app](#the-android-app)
- [Deployment](#deployment)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)
- [Where to read more](#where-to-read-more)
- [Four deliberate deviations from the brand doc](#four-deliberate-deviations-from-the-brand-doc)

## At a glance

| | |
|---|---|
| Clients | The website (Next.js 16, React 19) and the Android app (Expo SDK 58, React Native 0.88) |
| Backend | This repo's Next app — `app/api` and `lib/` — on Vercel, functions in `hnd1` (Tokyo) |
| Database | Supabase Postgres, read and written only by the server's service-role client |
| Identity | Privy — email, Google, passkeys, Solana wallets; an embedded Solana wallet for accounts without one |
| Agent | The website's chat is answered by a team (`runTeam` in `lib/agent/team/`); the app, Telegram and voice run `runAgent`. Both are Anthropic first, Gemini as fallback |
| The Desk | A committee of models from Anthropic, Cohere, Google, Groq, OpenRouter and Mistral (OpenAI when a model is set); a seat is filled only when its key is set |
| Prices | CoinGecko is the price of record for every coin and Solana token it prices; Pyth where CoinGecko's price is missing, stale or not something it carries (shares, indices, FX, metals), with Yahoo Finance and the exchanges standing in for any feed Pyth's plan refuses. Binance, OKX and Hyperliquid for candles, funding and open interest. See [Prices of record](#prices-of-record) |
| Trading | Hyperliquid perps through an API wallet the person approved — paper by default, live only with `AUTOTRADE_LIVE=1` |
| On-chain | Solana (swaps through Jupiter), one EVM address on Ethereum, Base, Arbitrum, BNB Chain and Robinhood Chain (swaps through LI.FI), and a Sui wallet |
| Notifications | Telegram (website), push and an in-app inbox (Android), every five minutes |
| Node | 24.x, pnpm 10 |

## What's new

Twenty features first landed on `main` between 18 and 25 November 2026 — the
dates are each feature's first commit — followed by price fixes and launch
hardening on 26 November. Each is described under [Features](#features).

| Date | What shipped |
|---|---|
| 18 Nov | An AI team behind every website answer · AI funds (`/funds`) · Agent rails (`/agents`) |
| 21 Nov | Trade from the chart · your trading record, with what-ifs, in Ask Elyra · the Daily Briefing (`/briefing`) · copy trading (`/automation/copy`) · Tokenized stocks (`/stocks`) · Simplified Chinese · Research's Arbitrage and Sentiment tabs · saved workspace layouts · voice conversations |
| 23 Nov | The Strategy lab (`/strategies`): a designer, a library and an AI lab |
| 25 Nov | Arena leagues · the Desk (`/desk`) · Insider watch · Paper and Live accounts · Scout (`/scout`) · Polymarket scan and baskets |
| 26 Nov | Shares and indices priced from Yahoo Finance, and single coins from the exchanges, wherever Pyth's plan refuses a feed; one refused coin no longer blanks every crypto price; a slow Pyth call is asked twice · the Desk and leagues hardened before launch (migrations 0036 and 0037) |
| 8 Dec | [Exit Watch](#exit-watch) (`/exit-watch`): what leaving a Solana position would cost at every size, with pool evidence, round-trip sizing, saved checks, alerts, a guarded sale and an on-chain receipt (migrations 0038–0041), and a tokenized NVIDIA share as a sample beside the crypto ones · CoinGecko becomes the price of record — the watchlist, the chart's live line, wallets on every network, portfolio marks, alerts, the events feed, tokenized stocks and the agent — with Pyth as the fallback; every price names its source and time |

A 37-second film of the twenty is in `marketing/elyra-update`.

## Exit Watch

**Live:** <https://try.getelyra.xyz/exit-watch>. Signed out, open the
**Demo** tab and run a sample. You don't need an account and nothing is
installed.

Exit Watch tells someone holding a Solana token what leaving would cost at
every size. It asks Jupiter how much USDC it would pay for 10%, 25%, 50%, 75%
and all of the position. It values each quote with CoinGecko's price for the
same tokens and draws the shortfall in basis points against a tolerance you
set. The largest size within tolerance is what you could sell right now at an
acceptable cost.

![Exit Watch beside the chart, signed out, running the WIF sample](docs/exit-watch/exit-watch-workspace.png)

![An exit check of the GOAT sample: summary, the exit curve and every tested size](docs/exit-watch/exit-watch-check.png)

The two images are crops of live runs on 8 December 2026, at 15:57 and 15:59 UTC. In the
GOAT sample, the reference value of 2,500,000 GOAT is $25,908.45. Jupiter
quoted 25,476.57 USDC, worth $25,470.86 at CoinGecko's USDC price. That is
$437.60 short, or 168.9 bps, which is over a 100 bps tolerance. The largest
size within tolerance is 25%.

### What it does

The first three work signed out on the live site. The rest need you to sign
in, and need migrations `0038`–`0041` on the server.

- **Exit check.** Five indicative Jupiter quotes for the position, against
  CoinGecko's reference value. You get the exit curve, the exact USDC for
  each size and the largest size within tolerance.
- **Pool evidence.** CoinGecko's top pools for the token, with reported
  reserves, volume and buys and sells over 24 hours and the last hour. For
  PumpSwap and Meteora DAMM v2 pools it also shows the liquidity adds and
  removes CoinGecko records.
- **Size a buy.** A round trip before you enter: USDC into the token, then
  the token back into USDC for exactly what the first quote returned. It
  shows the gap at each size. Changing the tolerance re-judges the same
  quotes without asking Jupiter again.
- **Your wallet** (signed in). Scans the signed-in Solana wallet, including
  native SOL less a 0.01 SOL reserve. Opens an exit check on any holding.
  Portfolio's holding rows link here too.
- **History** (signed in). Saves a check's exact figures and compares two
  saved checks of the same holding, size by size.
- **Watch a size** (signed in). Re-checks one size every 15 minutes. It
  alerts in the website's bell and the app's inbox when that size goes over
  your limit or loses its route. Telegram and push are opt-in.
- **Sell a size → Review swap** (signed in). Opens Elyra's existing swap
  dialog with a fresh Jupiter order for exactly that size. The wallet signs
  it, and nothing is sent without that signature.
- **Receipts** (signed in). After a sale is sent, Exit Watch reads the
  transaction from the chain. It verifies that it is the order Elyra built
  and that the wallet sent exactly the token amount ordered and received
  canonical USDC. It sets the CoinGecko benchmark, the quote and the USDC
  received side by side. The network fee, account deposits and any tip are
  shown separately.

![Pool evidence and sources for the GOAT sample](docs/exit-watch/exit-watch-pools.png)

![Size a buy: a round trip of 1,000, 10,000 and 50,000 USDC through GOAT](docs/exit-watch/exit-watch-size-a-buy.png)

### The public samples

The Demo tab holds three fixed, illustrative positions of verified tokens:
400,000 WIF, 2,500,000 GOAT and 1,000 NVDAX, a tokenized NVIDIA share
(`lib/exitWatch/samples.ts`). Size a buy
uses 1,000, 10,000 and 50,000 USDC. The quantities are made up, but the
prices, pools and quotes are live. They are fixed so that the public page
can't be used to quote any token at any size: any other token needs a
session.

Samples are rate-limited to six checks a minute per address. Requests for
the same sample share one result for up to a minute. The result is
unchanged and carries its own times. Exit Watch also keeps its own quotes within Jupiter's
per-account rate limit (`lib/exitWatch/pace.ts`), so a busy page waits a few
seconds instead of failing. Signed out, nothing is saved.

### A tokenized share

NVDAX is Backed's NVIDIA xStock (mint
`Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh`, on Elyra's swap allowlist),
the deepest xStock on Solana. It runs through the same check and the same
screen, with three differences (`lib/exitWatch/shares.ts`):

- **The benchmark is CoinGecko's on-chain price** for a tokenized share
  (Backed's xStocks and Ondo's tokens), then the aggregate. Every other
  token keeps the aggregate first. When this sample was added, the
  aggregate sat 28 bps above the token's own pools, which would have read
  as a cost of leaving.
- **Shares per token come from the mint.** The token is Token-2022 with a
  scaled UI amount: the issuer raises a multiplier as dividends are
  reinvested. CoinGecko's price and Jupiter's quotes are both per stored
  token, so the exit's figures need no adjustment. The multiplier only
  converts the position into shares: 1,000 NVDAX was 1,002.82 NVDA shares.
- **The share's price is a separate reference.** Pyth's
  `Equity.US.NVDA/USD`, or Yahoo Finance standing in for it, shown with its
  source, time and market session ("regular session", "after hours",
  "market closed, last close"). It never changes a figure in the check.

At 16:35 UTC on 8 December, the whole 1,000 NVDAX quoted 129,115.87 USDC
against a reference value of $129,720.95: 48.6 bps short, and 47.0 bps at
every smaller size. The GOAT sample, a minute later, ran from 27.0 bps at
10% to 121.9 bps at 100%. The NVDAX curve is flat because Jupiter's RFQ
market makers (JupiterZ) quoted every size, not because of the pools.

A tokenized share is a token issued against the share, not the share
itself, and its issuer does not offer it to US persons. Exit Watch adds no
trading path for it. Selling one from **Your wallet** is the same
**Review swap** and swap guard, and a Sunrise-listed token still asks its
eligibility question at `/api/swap/build`.

### Try the wallet flow without sending money

1. Sign in with the header's **Connect** button. Privy creates an embedded
   Solana wallet if you have none.
2. Open **Your wallet** and press **Scan wallet**. Open a holding to run its
   exit check, and press **Save to history** to keep it.
3. Under **Sell a size**, press **Review swap**. The swap dialog opens with
   a fresh Jupiter order for exactly that size, already checked by
   simulation.
4. Close the dialog. Nothing is signed or sent until you approve the
   transaction in your wallet. The Receipts tab lists only sales that were
   signed and sent.

### How CoinGecko API is used

CoinGecko is the benchmark for every exit. All calls go through
`lib/providers/coingecko.ts`, on the server only. The key travels in a
header and never reaches the browser.

| Data | Endpoint | Shown as |
|---|---|---|
| Aggregated price of the token and of USDC, by mint | `GET /simple/token_price/solana?contract_addresses=…` | Reference value, and so every shortfall |
| On-chain price: first for a tokenized share, otherwise when the aggregate is missing or stale | `GET /onchain/simple/networks/solana/token_price/{addresses}` | Reference value, labelled on-chain |
| The token's top pools | `GET /onchain/networks/solana/tokens/{address}/pools` | Pool evidence |
| Recorded liquidity adds and removes | `GET /onchain/networks/solana/pools/{pool}/liquidity_events` | Pool evidence, PumpSwap and Meteora DAMM v2 |
| Holdings in the wallet scan | CoinGecko's price by mint, through `resolveTokens` | Each holding's value |

A CoinGecko price observed more than 15 minutes ago is stale. It is shown
and marked, and no size is called within tolerance against it. If CoinGecko
fails, the quotes still show, but there is no reference and no shortfall.
Every place that shows CoinGecko data says so beside it ("Price data by
CoinGecko" or "On-chain data by CoinGecko"), with a link to CoinGecko's API
page and its
[attribution guide](https://brand.coingecko.com/resources/attribution-guide).
Without a key, pools come from GeckoTerminal's public API and are credited to
GeckoTerminal.

### How Solana is used

- **Mints and base units.** Every token is named by its mint address. A
  token that isn't on Elyra's verified list is labelled by that address,
  never by its claimed name. Each mint's decimals are read from the mint
  account over RPC. Amounts and prices are carried as base-unit integers and
  decimal strings.
- **Shares per token.** For a tokenized share, the mint's Token-2022
  scaled-UI-amount multiplier is read with the mint account, applying a
  scheduled change once its time has passed.
- **Balances.** The wallet scan and a sale read the wallet's token accounts
  and native SOL from Solana RPC (`lib/solana/holdings.ts`). The balance is
  read again before a sale.
- **Quotes.** Jupiter's Swap V2 `/order` for the exact base units, with no
  wallet named. Those are quote-only orders, with nothing to sign.
- **The sale.** It goes through Elyra's one swap path
  (`lib/wallet/runSwap.ts`):
  - Jupiter builds the order for the person's wallet.
  - `/api/swap/build` simulates it with the swap guard and refuses any
    transaction that would move more than the sale.
  - The person signs in their own wallet, and `/api/swap/submit` sends it.
  - Exit Watch records the order before the bytes are sent.
- **The receipt.** It is read from `getTransaction` and checked against the
  recorded order and the wallet's own balance changes
  (`lib/exitWatch/receipt.ts`). Only `verified` states what arrived.

### Run it yourself

```bash
pnpm install
cp .env.example .env.local
pnpm dev                     # http://localhost:3000/exit-watch
```

The server needs its seven required variables to start (see
[Environment variables](#environment-variables)). Exit Watch reads these:

```bash
SOLANA_RPC_URL=             # mint accounts, balances and receipts (required)
JUPITER_API_KEY=            # quotes and sales; without it, Jupiter's keyless rate
COINGECKO_PRO_API_KEY=      # paid plan: aggregate, on-chain and liquidity events
COINGECKO_API_KEY=          # Demo key, used when there is no paid key
NEXT_PUBLIC_SOLANA_RPC_URL= # browser signing in the swap dialog
CRON_SECRET=                # the five-minute tick that runs alerts and receipts
```

With neither CoinGecko key set, a check still completes: prices come from
CoinGecko's keyless API and pools from GeckoTerminal. Liquidity events are
then marked as not on the plan. Saved checks, alerts, sales and receipts
need migrations `0038`–`0041`. Apply them in order (see
[The database](#the-database)), or paste `supabase/migrations/_apply_all.sql`
into a fresh database. Each file can be run twice safely.

### Built since 1 December

Exit Watch did not exist before December. Everything above landed in one
commit on `main` on 8 December 2026:
[`7af8b56`](https://github.com/Ayushjhax/Elyra-dashboard/commit/7af8b5633de2753090ebacc8d76b2ffca61171a1),
along with CoinGecko becoming the price of record across Elyra. It contains:

- the CoinGecko and Jupiter quote-only data layer and the exit engine;
- the exit curve, wallet scan and Portfolio entry point;
- Size a buy;
- pool evidence and saved checks (`0038`);
- alerts (`0039`);
- review and sign (`0040`);
- execution receipts (`0041`).

Quote pacing, the GeckoTerminal credit, the tokenized-share sample, these
screenshots and this section came after that commit. A three-minute demo script is in
[`docs/EXIT_WATCH_DEMO.md`](docs/EXIT_WATCH_DEMO.md).

## What Elyra will and will not do

**Elyra's own model never moves money.** No tool in the agent's registry
places an order or builds a transaction, and a prepared action is rebuilt by
the server from live state, never taken from what a model wrote. The only
tools that change anything — creating or deleting a prediction alert — run
only when the operator's own message asks for it.

Money moves in three ways, each with one path in the code:

- **Swaps and transfers the person signs.** The server builds the
  transaction, the person's own wallet signs it, and the server submits and
  confirms it; a prepared action becomes `confirmed` only with that
  signature. Solana goes through `lib/wallet/runSwap.ts`, the EVM chains
  through `lib/wallet/runEvmTx.ts`, and Sui through `lib/wallet/runSuiTx.ts`.
  No Solana swap reaches the wallet until the swap guard has simulated it.
- **Hyperliquid perps through trading automation.** The person approves an
  API wallet from their own wallet: a key that can place and cancel orders
  and cannot withdraw. Rules, the chart's ticket, limit orders, copy trading,
  Scout's auto-buys, AI funds and agent rails all trade through
  `lib/autotrade/` — market orders through `openMarketTrade`, resting limit
  orders through `orders.ts` — and every close goes through `closeTrade`.
  Every entry carries its take-profit and stop-loss and is held to limits
  that are constants, not settings (`LIMITS`, `accountGate`), and
  everything starts on paper. Live orders need `AUTOTRADE_LIVE=1`, and go to
  testnet unless `HYPERLIQUID_NETWORK=mainnet`.
- **Outside agents, held to the person's terms.** An agent key reaches
  `/api/mcp` and `/api/v1/tools`. It reads market data, and account data only
  with that scope. It can ask for a swap or a payment through agent rails,
  which the person signs, or manage an AI fund inside the charter its owner
  wrote.

Venue connections are read-only: a Binance balance, an exchange order or a
perp elsewhere links to its venue, and nothing in `lib/exchange/` places,
closes or cancels one. Price alerts tell you; they never trade. The Arena,
Polymarket baskets and the Desk are points, paper and words: nothing in them
moves money.

Nothing on either client is sample data:

- **The agent is live.** It reads real prices, funding, open interest and —
  where an exchange is connected — real positions and equity. The website's
  chat is answered by a team of agents; the app's Elyra tab, voice and
  Telegram call `runAgent`. Replies stream, and their sources come from what
  the tools returned.
- **The ledger is the account's own.** Holdings, venue perps and DeFi
  deposits come from `/api/portfolio`, marked to live prices, and History
  reads the wallets' transactions. Signed out, a surface asks you to connect;
  an empty list means the read succeeded and found nothing.
- **A record is only what happened.** A copy-trading set, an AI fund, the
  Desk's scoreboard and the Arena's ladders show only what was traded,
  settled or scored. Elyra's own copy-trading sets trade on paper and say
  so, and a backtest is always labelled as one.

`docs/ELYRA_BRAND.md` is the source of truth for colour, type, spacing and
voice, on both clients. Every token is declared once in `app/globals.css`;
`lib/tokens.ts` is the app's mirror of them as values, and
`lib/tokens.test.ts` holds the two identical. No component on either client
holds a colour value.

## Features

### On the website

- **The trading workspace.** A TradingView chart that is always the focus,
  with pivot levels, drawing tools and price alerts set straight from the
  chart. Beside it: the watchlist, live signals, an activity feed, trading
  activity (spot, perps, orders, history) and automation. Columns resize,
  fold and remember themselves; focus mode clears everything but the chart.
  Layouts save the whole arrangement under a name and switch it in one move
  (the rail's settings menu, or ⌘K); four are built in.
- **Trade from the chart.** The chart's Trade button opens a ticket for the
  market on screen: long or short, market or limit, with the limit's price
  offered from Hyperliquid's book (bid, mid, ask), the chart's pivots and the
  day's range. Every entry carries its take-profit and stop-loss. Before it
  is sent, the ticket walks the live order book for the size, so you see the
  spread, the depth and what the order would fill at. Afterwards each fill
  reports its price against the mid it was sent at. Open positions close
  25%, 50%, 75% or all, and their take-profit and stop-loss move by hand.
  It is paper unless live trading is on (see Trading automation in
  `CLAUDE.md`).
- **Live and Paper.** Two accounts side by side, switched in the top bar on
  every page. Paper starts with $100,000 in virtual funds, trades at
  Hyperliquid's live prices less fees and slippage, and never touches your
  money. While it is on, a band under the header shows its equity and what
  is available. The chart's ticket and Automation's order forms send to
  whichever account is on, and a signal card's Paper trade tries a signal
  without a fill. The balance is the trades it is made of, and it resets to
  $100,000 when nothing is open.
- **Trading automation** (`/automation`). Rules that trade Hyperliquid perps
  by themselves: a strategy, a market and a timeframe, read on Hyperliquid's
  own candles every five minutes, each entry with its take-profit and
  stop-loss, inside limits that are constants, not settings (`LIMITS` in
  `lib/autotrade/rules.ts`). Limit orders rest on the book, and Trade now
  places a market order. The markets are Hyperliquid's crypto and memecoin
  perps and trade[XYZ]'s Nasdaq stock perps. Every rule starts on paper and
  goes live only from its own switch, with `AUTOTRADE_LIVE` set.
- **Copy trading** (`/automation/copy`). Group your automation rules into
  sets and share one under your Arena handle, or copy someone else's. When a
  copied set's rule enters, the same trade opens in your account on the same
  five-minute check: your size, the leader's exits, your account's limits.
  It closes when the leader closes. Elyra runs three sets of its own on paper,
  so there is something to copy from the first day. Their records are only
  what they have traded, and a labelled backtest sits beside them.
  `docs/COPY_TRADING.md`.
- **Ask Elyra.** The agent, in a column beside the chart (a drawer below
  1280px). It leads with a decision brief for the selected market — range,
  EMA, pivots, your exposure, your nearest alert — and answers questions with
  streamed replies, the tools it used, and sources taken from what those
  tools returned. It accepts images, PDFs and text files, and dictation. On
  the website a team answers: Research gathers figures with the tools,
  Strategy reviews them, Execution checks any request to move capital, and
  an orchestrator writes the one reply, with every figure traced to a tool
  result (`lib/agent/team/`).
  Ask about any token and it pulls several sources into one summary:
  - "Tell me about SOL": price, market cap, rank, FDV, volume and supply
    (CoinGecko; the price from Pyth when CoinGecko has none), each cited
    with its source and time. For a Solana token it adds holders, liquidity, flows
    and links (Jupiter).
  - "Is this token safe?" with its mint: a 0–100 score with each deduction,
    covering on-chain mint and freeze authority, holder concentration,
    liquidity, and Rugcheck's reading.
  - "What's the sentiment for BTC?": Fear & Greed, funding, relative
    strength and flows.
  - "Compare ETH and SOL", and "what's the S&P doing?": SPY, QQQ, the Dow,
    the VIX, gold, oil, DXY and the 10-year yield.
  - "Deep research on BONK": a full report, saved under Your deep research
    in the agent's Research tab.

  Type `/` in the composer for shortcuts (`/analyze`, `/safe`,
  `/sentiment`, `/compare`, `/macro`, `/deep`, `/research`), or press
  Analyze on the chart. Each reply names its sources and offers follow-ups.
  It also answers questions about your own automation record. Ask "how much
  capital has my X rule needed, and what has it returned?" or "what would
  have happened to my X trades without the stop-loss?" and it reads your
  trades. For a what-if, it replays them on Hyperliquid's candles with the
  exits you name, liquidation included, and says what the replay assumes.
  Each rule on `/automation` offers both questions.

  **Voice conversations.** Start one and talk; Elyra answers aloud in the
  voice you pick, the microphone is off while it speaks, and three silent
  turns pause it. A spoken order is read by code, not the model: it becomes
  a ticket, read back to you, and a spoken "confirm" may place paper only —
  live money needs a tap (`lib/voice/`).
- **Capital Intelligence** (`/personalized`). Questions about your own money,
  answered from a context assembled deterministically before any model is
  called: holdings, venues, DeFi, preferences you have saved ("keep any one
  asset under 25%"). The model has no tools here — its only job is to explain
  numbers it was given — and a reasoning question is checked by a second
  model for unsupported figures before it is answered
  (`lib/personalized/orchestrator.ts`).
- **Portfolio and assets** (`/portfolio`, `/assets`). Your wallets on seven
  networks — Solana, one EVM address on Ethereum, Base, Arbitrum, BNB Chain
  and Robinhood Chain, and a Sui wallet — with Hyperliquid and Binance in one
  ledger: holdings, DeFi deposits, history, and the equity curve, returns,
  drawdown and a daily P&L calendar, from a daily close written for every
  account with a wallet. Tokens outside Elyra's verified lists are shown as
  unverified and never counted. Swaps and transfers are built by the server
  and signed in your wallet.
- **Intelligent Portfolios** (`/invest`). Published model portfolios —
  Treasury income, balanced income and more — that you buy holding by
  holding into your own wallet. What a portfolio holds is counted only from
  proven fills, and held to the real wallet balance (`lib/invest/`).
- **Tokenized stocks** (`/stocks`). Every tokenized stock and ETF Elyra knows,
  grouped by the share behind it. The issuers are Sunrise (Backpack/Trek
  tokens), Backed's xStocks and Ondo on Solana, and Robinhood on Robinhood
  Chain. For each share it shows:
  - the share's price, from Pyth — or from Yahoo Finance while Pyth's plan
    does not cover equities, labelled as such;
  - each token's price by its mint — CoinGecko's, its on-chain pool price
    where CoinGecko lists no coin, Jupiter's as a last resort — and its
    premium to one share;
  - how that issuer mints and redeems (the primary market);
  - where the token trades (the secondary market).

  Solana tokens trade in your wallet through the one swap path. Sunrise's
  stocks are quoted across Sunrise's routes (Jupiter, Titan, DFlow and its
  RFQ market makers), and only after the request's country and your own
  confirmation clear their eligibility rules: no US persons, PRC residents
  or sanctioned jurisdictions. Robinhood's are shown, not traded. See
  `lib/sunrise/` and `lib/equities/`.
- **Research** (`/research`). Ten tabs:
  - Reports: PDFs, stored privately.
  - Backtests: a strategy engine with robustness checks and PDF results. A
    result on a market and timeframe that a rule can trade offers "Run on
    paper", which fills a new paper rule on `/automation` with the same
    strategy and parameters.
  - Prediction Markets: Polymarket, read-only.
  - Market Recap and Signals.
  - Insider watch: fresh Hyperliquid wallets whose first trade is big, found
    in Hyperliquid's public records every five minutes, with where the entry
    sat in the week before and how the bet has gone since. A flag is a
    pattern, never proof or an accusation. A watch lights the bell when one
    is flagged (`lib/insider/`).
  - Arbitrage: Hyperliquid's perps against Binance's spot and perps. It shows
    the basis and the funding gap net of taker fees, and how many days a
    funding gap takes to pay its fees. These are observations; Elyra trades
    none of them.
  - Sentiment: the Fear & Greed Index, how Hyperliquid's perps are
    positioned (funding and open interest), and how broad the day's move is.
    Each is shown as it is; there is no blended score.
  - Yield and Unlocks.

  The page also has SEC filings, insider activity and XBRL facts straight
  from EDGAR.
- **Signals.** Elyra's own market signals, smart-money consensus from the
  Hyperliquid leaderboard, and the external signal engine when it is running.
- **Strategies** (`/strategies`). Trading rules as data: a designer for entry
  and exit conditions over prices, averages, RSI, MACD, Bollinger bands and
  more, with risk limits; a library of well-known strategies, each written
  with how it tends to fail; and an AI lab that proposes strategies in the
  same vocabulary, checks each one and backtests what survives. Every design
  is backtested on Binance's candles, and a result can become a new paper
  rule. Nothing here trades (`lib/strategies/`).
- **Scout** (`/scout`). Paste a YouTube video, a post on X or an article, and
  Scout lists its claims, keeps only those whose quote is really in the
  source, and grades each by its evidence — a listing claim is confirmed only
  by the named exchange's own feed. Smart money shows what the leaderboard's
  wallets actually did, counted by wallet. Auto-buys fire only on signals
  code detects, never on a read, and are paper unless you choose live. Poly
  scan and Poly baskets read Polymarket; baskets are paper only. It runs on
  free sources (`docs/SCOUT.md`).
- **The Desk** (`/desk`). A committee of AI models from several labs —
  Anthropic's chair and seats, Cohere, Gemini, and open models on Groq,
  OpenRouter and Mistral — forecasts one question the market settles: will
  this market close above its price now, in four hours, a day or a week?
  Members read one fact sheet built by code, work independently, review each
  other's views anonymised, and vote; code pools the vote, weighted by each
  seat's measured accuracy, and the chair writes the memo with the dissent.
  Every forecast is scored when the market settles, and the scoreboard shows
  whether the committee beats its best member. Words only — it never trades
  (`docs/DESK.md`).
- **Arena** (`/arena`). Trading as a game and a sport, in six tabs: Today, a
  daily chart puzzle, leagues — friends snake-draft markets and play a season
  of head-to-head rounds scored on Hyperliquid's daily opens — calls with
  tamper-evident receipts, your closed trades reviewed beside a paper
  ticket, and ladders ranked on judgment (the puzzle rating and the calls'
  Brier score, never profit). Points and paper only: no buy-in, no prize,
  nothing staked (`docs/ARENA.md`).
- **AI funds** (`/funds`). An autonomous fund over your own capital: you
  write the charter, an agent key manages it, and Elyra is the administrator
  and risk officer — every order is checked against the charter on a fresh
  price, and a fund that hits its drawdown limit is halted and flattened.
  Every fund starts on paper and reaches live only by graduating; Elyra holds
  no key that can withdraw (`docs/AI_FUNDS.md`).
- **Agents** (`/agents`). Agent keys for outside AI agents, over MCP and a
  REST mirror, and agent rails: a mandate you grant lets an agent ask for a
  swap, a payment or a perp order. Each ask is priced, its payee screened
  against the OFAC list, decided and recorded in a hash-chained ledger; swaps
  and payments are signed in your own wallet, and payment requests are
  Solana Pay links with a public page at `/pay/[id]`
  (`docs/AGENT_API.md`, `docs/AGENT_RAILS.md`).
- **World markets** (`/markets`). Every exchange priced in its own currency,
  with its session hours and holidays from the schedule Pyth publishes, and
  a short brief written from the prices. A market whose local feeds are not
  live shows through funds and New York listings, labelled as such.
- **Events** (`/events`). A feed only Elyra's AI posts to: a new hack from
  DefiLlama's record, an 8% move in BTC, ETH or SOL, or an anniversary from a
  reviewed history, each written from its facts. You like, save and share.
- **Daily briefing** (`/briefing`). Ten crypto developments every morning at
  08:00 Beijing time (00:00 UTC), in English and Simplified Chinese, each with
  its sources linked. Each item comes from six newsrooms' RSS feeds, Snapshot
  votes in the DAOs Elyra follows, or DefiLlama's hack record. Below the ten
  is "And more": movers, stablecoin yields and BTC/ETH/SOL signals, computed
  at publication. Copy gives the numbered 1️⃣…🔟 text, ready to post.
  Past days stay readable. See `lib/briefing/`.
- **Referrals** (`/referrals`). A code per account, first-touch attribution
  through `/r/[code]`, and points once a referred account holds value — the
  programme is fixed in `lib/referrals/config.ts`, not set per deployment.
- **Telegram.** A bot that answers questions, sets alerts, prepares swaps for
  review in Elyra and sends notifications, plus a Mini App (`/telegram`).

### On Android

The same product on a phone: Markets with an asset screen per symbol, a
Portfolio tab, Ask Elyra with streaming and attachments, Research, and an
Account tab with the wallet, connections, alerts, notifications and account
deletion. Sign-in includes the phone's own Solana wallet through Mobile Wallet
Adapter, and everything Telegram does on the website happens natively. See
[The Android app](#the-android-app).

## Architecture

```
   Website (browser)         Android app (Expo)          Telegram · outside agents
   Next.js pages             Expo Router screens         bot + Mini App · MCP and REST
          │                          │                        │
          │      HTTPS, Privy access token on every call      │ webhook · agent key
          └──────────────┬───────────┴────────────────────────┘
                         ▼
         app/api — one API for every client (Vercel, hnd1)
         lib/    — shared logic; its pure half is imported by the app
                         │
   ┌─────────┬───────────┼───────────┬─────────────┬─────────────┬─────────────┬──────────────┐
   ▼         ▼           ▼           ▼             ▼             ▼             ▼              ▼
 Supabase  Privy       runAgent,   The Desk      Market data   Chains        Hyperliquid    Companion
 Postgres  verify      runTeam     Anthropic,    CoinGecko;    Solana, EVM,  /exchange      services
 (+ pg_cron tokens     Anthropic   Cohere,       Pyth, Yahoo   Sui; Jupiter, (automation    signal engine,
 jobs)                 → Gemini    Gemini, …     as fallback;  LI.FI         only)          smart-money
                                                 Binance, OKX,                              tracker
                                                 Hyperliquid
```

- **One API.** Every client goes through `app/api`. The app never talks to
  Supabase, an RPC, CoinGecko, Pyth, Jupiter, an exchange or a model provider directly.
- **One agent loop.** `runAgent` and the website's team (`runTeam`) share
  `toolLoop` (`lib/agent/loop.ts`) and the conversation's storage; no surface
  holds prompt text or tool definitions.
- **One path for each kind of money.** Orders through `lib/autotrade/`, with
  one close path (`closeTrade`); swaps through `runSwap`, `runEvmTx` and
  `runSuiTx`. See [What Elyra will and will not do](#what-elyra-will-and-will-not-do).
- **One delivery pass.** Each notification event is claimed once and fanned
  out per channel: Telegram for a linked chat, a push and the inbox for an
  app device.
- **Keys stay on the server.** Every upstream key — CoinGecko, Pyth, the paid RPCs,
  Jupiter, Birdeye, the models, a person's encrypted Hyperliquid API wallet —
  is attached server-side. The only values a
  client sees are `NEXT_PUBLIC_` (website) and `EXPO_PUBLIC_` (app) ones.

## Tech stack

| Layer | Website and API | Android app |
|---|---|---|
| Framework | Next.js 16.3 (App Router), React 19.2 | Expo SDK 58, React Native 0.88, Expo Router |
| Language | TypeScript 5 | TypeScript 6 |
| Styling | Tailwind CSS 4, tokens in `app/globals.css` | `lib/tokens.ts`, `<Text variant>` in `src/theme/` |
| UI primitives | Radix (dialog, tabs, tooltip, scroll area), lucide-react | @gorhom/bottom-sheet, lucide-react-native, react-native-svg |
| State | zustand 5 | zustand 5 over AsyncStorage |
| Auth | `@privy-io/react-auth`, `@privy-io/node` | `@privy-io/expo`, react-native-passkeys, Mobile Wallet Adapter |
| Chains | `@solana/kit` and `@solana-program/*` (Solana), `viem` (EVM), `@mysten/sui` (Sui) | Solana signing only — the server builds every transaction |
| Data | `@supabase/supabase-js` (server only) | the API only |
| Charts | TradingView `tv.js` widget | TradingView widget in an allowlisted WebView |
| PDFs | `@react-pdf/renderer` | expo-sharing |
| Push | `expo-server-sdk` | expo-notifications over FCM |
| Validation | zod | zod |
| Tests | vitest 4 | jest-expo, Testing Library, Maestro flows |
| Build and host | Vercel (Hobby), or the `Dockerfile` | EAS Build, the Solana dApp Store |

## The repository

```
app/                 the Next.js app
  page.tsx             returns null — Home *is* the workspace AppShell mounts
  agent/ dashboard/ portfolio/ stocks/ invest/ automation/ strategies/
  arena/ desk/ scout/ funds/ agents/ markets/ events/ briefing/
                       routes that open beside the chart
  assets/ personalized/ referrals/ research/   full-bleed routes
  telegram/ pay/       standalone: the Telegram Mini App, a payment request's page
  r/[code]/            referral links
  api/                 the one API both clients use (see "The API")
  .well-known/         assetlinks.json for Android App Links and passkeys
  globals.css          every brand token, declared once
components/          the website's components
  shell/ workspace/    the frame, rail, header, columns and grid
  panels/              the chart, its alerts, smart money
  agent/               Ask Elyra, the decision brief, signals, SEC research
  personalized/        Capital Intelligence
  research/            the ten Research tabs
  trade/ automation/ copy/ paper/   the chart's ticket, rules, copy trading, Paper
  arena/ desk/ scout/ strategies/ funds/ rails/
  markets/ events/ briefing/ equities/ invest/
  assets/ portfolio/ wallet/ connections/ referrals/ telegram/ ui/
lib/                 shared logic; the pure half (listed in lib/core.ts) is imported by the app
  agent/               runAgent and the team: the loop, prompts, tools, providers, sources
  personalized/        Capital Intelligence: intent, context, orchestration
  market/              the price of record (prices.ts): CoinGecko, then Pyth and its
                       Yahoo and exchange stand-ins; Binance, OKX,
                       Hyperliquid; indicators, levels, precision
  autotrade/ copy/ paper/ funds/ rails/ agentApi/   everything that places an order or asks for one
  arena/ desk/ scout/ poly/ strategies/ insider/ events/ briefing/ markets/
  equities/ invest/ sunrise/ evm/ sui/ voice/ i18n/
  exchange/            read-only venue clients; credentials encrypted at rest
  portfolio/ wallet/ solana/ actions/ alerts/ notifications/
  research/ backtest/ prediction/ smartmoney/ signals/ referrals/ telegram/
  layout.ts            the shell's geometry — the one authority
  store.ts             the website's zustand store
  format.ts            every number is formatted here
  env.ts               every environment variable is read here
supabase/            migrations, the schema notes and the delivery scheduler
scripts/             Telegram webhook, Supabase setup, migration bundling, smoke test
docs/                brand, providers, deploy, release, QA, Telegram, porting map, store, legal,
                     and one per product: Arena, the Desk, Scout, copy trading, AI funds,
                     agent rails, the agent API
marketing/           the launch film, the teaser and the update film (Remotion projects)
mobile/              the Android app — a standalone Expo project
  src/app/             Expo Router screens (tabs: Markets, Portfolio, Elyra, Research, Account)
  src/components/      the app's components
  src/lib/             API client, stores, signing, push, auth
  src/theme/           fonts and <Text variant>, from lib/tokens.ts
  .maestro/            end-to-end flows
CHANGELOG.md         every app version published to the dApp Store
```

`mobile/` has its own `package.json`, lockfile, lint and tests. The web's
tsconfig, eslint and vitest exclude it, and `.vercelignore` keeps it out of
the website's upload — EAS builds the app, never Vercel.

## Getting started

### Prerequisites

- **Node 24** (`engines` in `package.json`, and what CI runs) and **pnpm 10**
  (`corepack enable` gives you the right one).
- A **Supabase** project, a **Privy** app and an **Anthropic** API key for
  anything beyond the signed-out shell.
- For the app: the **Android SDK** with `adb`, and an emulator or a phone
  with USB debugging on. An **Expo** account for EAS builds.

### Running the website and the API

```bash
pnpm install
cp .env.example .env.local   # then fill it in; see below
pnpm dev        # http://localhost:3000
pnpm build      # production build
pnpm start
```

The server refuses to boot without its seven required variables, and names
every one that is missing in a single error (`lib/env.ts`). With those set,
the workspace renders; prices need `PYTH_API_KEY`, whose catalogue is the
list of assets Elyra knows (CoinGecko prices them keyless, at a low rate
limit, without a CoinGecko key) — without it the price surfaces say prices
are unavailable rather than showing an estimate — and
everything that belongs to an account needs sign-in and the database.

### Environment variables

`.env.example` documents every variable, what reads it and what happens
without it. In summary:

**Required to boot**

| Variable | What it is |
|---|---|
| `ANTHROPIC_API_KEY` | The primary model provider; every run is tried here first |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The Supabase project |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only — bypasses RLS, never import it in a client component |
| `NEXT_PUBLIC_PRIVY_APP_ID` | Exactly 25 characters; any other length fails the build |
| `PRIVY_APP_SECRET` | Verifies access tokens on the server |
| `CREDENTIALS_ENC_KEY` | AES-256-GCM key for stored exchange credentials — 32 bytes, `openssl rand -base64 32`. Rotating it makes every stored credential undecryptable |

**Needed by a feature** — each degrades on its own and says so

| Variable | Without it |
|---|---|
| `PYTH_API_KEY` (`PYTH_API_URL`) | No asset catalogue, so no prices; the dashboard shows its error state. Pyth is also the fallback wherever CoinGecko has no fresh price, and the only price for shares, indices, FX and metals. With a key whose plan refuses a feed, that feed is priced from Yahoo Finance or the exchanges instead, and labelled as such |
| `COINGECKO_PRO_API_KEY` | CoinGecko — the price of record — is read on Demo with `COINGECKO_API_KEY` (cached 60 s, 100 calls a minute, a monthly allowance), or keyless (on-chain prices from GeckoTerminal's public API, no aggregate price by mint) when neither is set. A Pro key refreshes coins every 30 s and on-chain prices every 10 s. Whichever is set, a CoinGecko rate limit or outage hands the price to Pyth, labelled as such |
| `SOLANA_RPC_URL` | Wallet balances and history say the RPC is unconfigured. Use a paid endpoint; there is deliberately no fallback to the public one |
| `NEXT_PUBLIC_SOLANA_RPC_URL` | Signing fails in Privy's confirm modal. A **separate**, browser-safe key restricted to your domains. Treat it as required |
| `JUPITER_API_KEY` | Pricing falls back to Jupiter's keyless tier and drops prices under load |
| `SUNRISE_API_KEY` | Backpack Securities' tokenized stocks come from Jupiter's free token index and are quoted by Jupiter instead of across Sunrise's routes. Issued by Sunrise on request (contact@sunrise.xyz) |
| `BIRDEYE_API_KEY` | No price fallback for mints Jupiter cannot price, and no history |
| `GEMINI_API_KEY` (`GEMINI_MODEL`, `GEMINI_TRANSCRIBE_MODEL`, `GEMINI_TTS_MODEL`) | No model fallback, no dictation in Firefox and Brave, and Elyra's voices fall back to the browser's own |
| `SEC_USER_AGENT` (`SEC_MAX_RPS`) | No filings-backed research. Format: `Company Name contact@domain` |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` | Telegram routes answer 503; nothing else changes |
| `CRON_SECRET` | The delivery route accepts only `TELEGRAM_WEBHOOK_SECRET` |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | The market cache uses the `market_cache` table — slower, still correct |
| `ELYRA_ENGINE_URL`, `SMART_MONEY_TRACKER_URL` | Those panels say the service is unreachable |
| `COHERE_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `MISTRAL_API_KEY` | Those seats at the Desk stay empty. The Desk needs two voting seats; the Anthropic seats use `ANTHROPIC_API_KEY` and the cross-market seat `GEMINI_API_KEY`. Each seat's model can be changed with its `DESK_*_MODEL` |
| `OPENAI_API_KEY` with `DESK_GENERALIST_MODEL` | The Desk's paid generalist seat stays empty; it has no default model |
| `AUTOTRADE_LIVE`, `HYPERLIQUID_NETWORK` | Every rule, ticket, copy and fund trades on paper. `AUTOTRADE_LIVE=1` lets live orders be sent at all; they go to testnet unless `HYPERLIQUID_NETWORK=mainnet` |
| `ETHEREUM_RPC_URL`, `BASE_RPC_URL`, `ARBITRUM_RPC_URL`, `BSC_RPC_URL`, `ROBINHOOD_RPC_URL` | That chain's balances are not read. The node's chain id is checked on every read |
| `SUI_GRAPHQL_URL` | Sui is read from the public endpoint, which is rate-limited |
| `COINGECKO_API_KEY` | A Demo key, used when there is no `COINGECKO_PRO_API_KEY`. Without either, CoinGecko is read keyless at the public rate limit, and more prices fall to Pyth |
| `TOKENOMIST_API_KEY`, `COINMARKETCAL_API_KEY` | The unlocks surface says its data is not configured |

**Tuning and the app**

| Variable | Purpose |
|---|---|
| `ANTHROPIC_MODEL` | The primary model |
| `ANTHROPIC_EFFORT` | How hard Claude thinks per step (`lib/agent/effort.ts`): `model` restores the model's default, `low`, `medium` or `high` sets every step |
| `AGENT_MAX_RUNS_PER_DAY` | Agent runs per account per UTC day (default 100) |
| `APP_URL` | Absolute origin for the Telegram webhook and deep links |
| `NEXT_PUBLIC_REFERRAL_BASE_URL` | Where referral links point (default `https://getelyra.xyz`) |
| `PRIVY_VERIFICATION_KEY` | Verifies tokens locally instead of fetching Privy's JWKS |
| `ENABLE_*` | Feature flags — set to `"false"` to turn off Kamino, Raydium, Polymarket, Hyperliquid, Binance, Telegram or the Mini App without a redeploy |
| `ENABLE_PREDICTION_REALTIME` | Holds a Polymarket websocket open; long-lived processes only |
| `APP_MIN_SUPPORTED_VERSION`, `APP_LATEST_VERSION` | The app's version gate |
| `ANDROID_CERT_SHA256` | The release key's fingerprint, for `assetlinks.json` |
| `EXPO_ACCESS_TOKEN` | Only if Expo's enhanced push security is on |

Anything without a `NEXT_PUBLIC_` prefix is server-only.

### The database

One Supabase project serves the website and the app. Authentication is Privy,
so `auth.uid()` is never set: every table has RLS enabled with no policies,
only the server's service-role client reads or writes, and every query
filters by `user_id`.

Apply the files in `supabase/migrations/` in order — each is idempotent — or,
on a fresh database, paste `supabase/migrations/_apply_all.sql` into the SQL
editor (rebuild it with `pnpm supabase:bundle`). The files run from `0001`
to `0041`: `0002` (smart money) comes from the signals repo and lives inside
the bundle, and there is no `0026`. `supabase/README.md` describes the
original tables; for everything since — trading automation, the Arena, the
Desk and the rest — each migration's header says what its tables are for,
and the product docs in `docs/` list them.

Two more one-time steps:

- Create a **private** Storage bucket named `research-reports` for report
  PDFs. Downloads go through `/api/research/reports/:id/download`, which
  re-checks ownership and signs a 60-second URL.
- If a connection fails with `TypeError: fetch failed` and no clue why,
  `pnpm supabase:setup` checks the three things that can be wrong — the URL
  does not resolve, the keys do not belong to it, the tables are not there —
  and with `--write` points `.env.local` at a new project.

### Notifications every five minutes

Vercel's free plan allows a cron once a day, so the five-minute delivery tick
runs from the database: pg_cron and pg_net call `/api/notifications/deliver`
with `CRON_SECRET` (`0013_delivery_schedule.sql`). `vercel.json` keeps one
daily run as a fallback; calling the route twice is safe, because every event
is claimed once before it is sent. The one-time setup is in
`supabase/SCHEDULER.md`. A new scheduled job goes there, never in
`vercel.json`.

The Daily Briefing has a job of its own, `elyra-briefing`
(`0027_daily_briefing.sql`). It calls `/api/briefing/run` four times in the
first hour after 00:00 UTC, with the same Vault secrets, so the briefing's two
model calls get a function's whole 300 seconds instead of sharing the
five-minute tick's.

A third job, `elyra-portfolio-track` (`0034_portfolio_tracking.sql`), writes
each account's daily close a little after 00:00 UTC, net of deposits and
withdrawals; the Portfolio page's equity curve and returns are built from it.

Before delivering, the tick runs every pass that works in the background, in
this order, each capped per run and each failing on its own: trading
automation, copy trading, AI funds, the Arena (calls, reviews, cards and
league rounds), Events, the Desk's settlements, agent rails, Insider watch
and Scout. A position row, a fire or a settlement is written before anything
is sent, so a bar never trades twice and a result is announced once.

One delivery pass claims each event and fans it out per channel: Telegram for
a linked chat, a push and the inbox for an app device. Notification
preferences apply to every channel; trade notices are not subject to alert
preferences.

### Telegram (website only)

Optional. With `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` and
`TELEGRAM_WEBHOOK_SECRET` set, register the webhook with:

```bash
pnpm telegram:webhook           # uses APP_URL, which must be https
pnpm telegram:webhook -- --info
pnpm telegram:dev               # a local bot against a tunnel
```

`docs/TELEGRAM.md` has BotFather setup and the security boundaries.

### Running the Android app

The app needs a development build, not Expo Go: Mobile Wallet Adapter, Privy
and the other native modules are not in Expo Go. You need the Android SDK and
an emulator or a phone with USB debugging on.

```bash
cd mobile
pnpm install
cp .env.example .env         # EXPO_PUBLIC_API_URL and the Privy app and client IDs
pnpm android                 # builds and installs a development build on the emulator
pnpm start                   # Metro, for a development build already installed
```

Run the API alongside it with `pnpm dev` in the repo root. Point
`EXPO_PUBLIC_API_URL` at it:

| Where the app runs | `EXPO_PUBLIC_API_URL` |
|---|---|
| Android emulator | `http://10.0.2.2:3000` |
| A phone on USB | `http://localhost:3000`, with `pnpm phone` |
| A phone on the same Wi-Fi | `http://<your Mac's IP>:3000` |
| Production | `https://api.getelyra.xyz` |

`pnpm phone` forwards ports 8081 (Metro) and 3000 (the API) over the cable
with `adb reverse`, then starts Metro, so the phone's `localhost` reaches the
Mac. The forwarding is lost when the cable is unplugged; run it again after
reconnecting.

Only `EXPO_PUBLIC_` values go in `mobile/.env`, and every one of them is
inlined into the bundle: the API URL, Privy's public app and client IDs, and
optionally a Sentry DSN (off until the privacy policy names Sentry). No
secret ever goes there. Push needs `google-services.json`, supplied as the
`GOOGLE_SERVICES_JSON` file variable — see `docs/mobile/notifications-setup.md`.

## Scripts

**Repo root** (the website and the API)

| Command | What it does |
|---|---|
| `pnpm dev` | The dev server on http://localhost:3000 |
| `pnpm build` / `pnpm start` | A production build, and serving it |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm lint` | ESLint |
| `pnpm test` / `pnpm test:watch` | vitest, once or watching |
| `pnpm smoke` | Smoke-tests a deployed API (default `https://api.getelyra.xyz`); read-only unless `--live-cron` |
| `pnpm supabase:setup` | Diagnoses the Supabase project `.env.local` names; `--write` rewrites it |
| `pnpm supabase:bundle` | Rebuilds `supabase/migrations/_apply_all.sql` |
| `pnpm market:coingecko-ids` | Regenerates `lib/market/coingecko/ids.ts`, the Pyth feed → CoinGecko coin table, from both public lists; an ambiguous match is left out until it is reviewed in the script |
| `pnpm telegram:webhook` | Registers the bot's webhook at `APP_URL`; `-- --info` shows it |
| `pnpm telegram:dev` | Runs the bot locally against a tunnel |

**`mobile/`** (the Android app)

| Command | What it does |
|---|---|
| `pnpm android` | Builds and installs a development build (`expo run:android`) |
| `pnpm start` | Metro, for a development build already installed |
| `pnpm phone` | `adb reverse` for ports 8081 and 3000, then Metro |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | tsc, `expo lint`, jest |
| `pnpm licenses:generate` | Regenerates the open-source licences screen |

## Checks, tests and CI

Keep both projects green:

```bash
pnpm typecheck && pnpm lint && pnpm test                     # the website (vitest)
cd mobile && pnpm typecheck && pnpm lint && pnpm test        # the app (jest-expo)
```

A web test is ported along with the code it tests. Several web tests guard
the boundary between the two: `lib/core.test.ts` (the app imports only pure
modules) and `lib/tokens.test.ts` (the app's tokens equal the website's).
`lib/layout.test.ts` sweeps every viewport from 900 to 2560px against every
combination of open columns.

- **CI** (`.github/workflows/ci.yml`) runs on every push to `main` and every
  pull request: typecheck, lint, vitest and `next build` for the website;
  typecheck, lint and jest for the app. It uses no secrets and deploys
  nothing.
- **End to end.** `mobile/.maestro/` holds Maestro flows for sign-in, alerts,
  wallet states, a streamed Ask Elyra reply, the inbox and account deletion.
- **Manual QA.** `docs/QA.md` is the list automation cannot check, run on a
  release candidate before every dApp Store submission; each run is recorded
  in `docs/verification/`.
- **After a deploy**, `pnpm smoke` checks the live API. With `SMOKE_TOKEN` (a
  Privy access token) it adds an authenticated read; with `CRON_SECRET`, a
  dry run of the delivery route.

# The website

## Layout

A trading workspace: a slim rail, a fixed header, and a page that scrolls
under it.

```
64px   header: wordmark · Trading workspace · search (⌘K) · Live | Paper · status · alerts · account
rail   account strip: value + 24h P&L · available · positions · 7-day line
                      · pending-action badge · column toggles · Focus chart
       256px          1fr                                 364px
       Watchlist      Chart: market · price · high/low/vol Elyra intelligence
       Live signals   Trading activity (All/Spot/Perps/…)  Ask Elyra · Signals
       Activity       Automation                           · Research (sticky)
```

Those are opening widths, not fixed ones, and they are a wide screen's. On a
laptop a column you have not resized opens narrower, so the chart keeps 60%
of the row: a 13-inch MacBook Air (1470px) opens at 230 | 784 | 320, where a
1920px screen opens exactly as drawn above. Below 1280px the agent becomes a
drawer; below 900px the workspace is one column with the widgets stacked
under the centre; below 640px the rail becomes a sheet behind the header's
menu button.

On a phone, beyond the columns:

- Trading activity's positions, orders and history are cards in a container
  under 40rem (`DataTable`'s `card`), so a P&L and its action are never behind
  a sideways scroll.
- Every field is 16px on a touch screen, so iOS does not zoom into it, and
  the keyboard resizes the page on Android (`interactiveWidget`), so the
  agent's composer stays above it.
- A popover keeps itself inside the viewport, and the workspace never
  scrolls sideways.
- The chart says to tap it; once tapped it holds the gestures, and a
  **Release chart** button hands them back. The full-screen button is
  dropped where the browser cannot do it (Safari on an iPhone), and on a
  phone on its side the plot is held to the room under the header.
- A tooltip that is the only place a reason or a definition lives opens on a
  tap (`Tip openOnTap`, `InfoTip`); Radix's tooltip alone never does on touch.

The agent's **Ask Elyra** view leads with a **decision brief** — where the
price sits in today's range, against its EMA and between yesterday's pivot
levels; your actual exposure to the market from `/api/portfolio`; and the
nearest alert you have armed, or the nearest level — and with any **action
awaiting review**. Those are real prepared actions: Elyra prepares a swap or a
perp move in Telegram, "Review in Elyra" stores it in `prepared_actions` for
ten minutes, and `/api/actions` lists it here. A ready swap opens the swap
dialog prefilled; it is re-quoted through Jupiter, signed in your wallet, and
only then recorded as confirmed, with the signature as evidence. A perp close
or a transfer says why it cannot be done here. The strip's badge counts them.

The chart's **Alerts** sets price alerts through `/api/alerts` and says where
a crossing goes: a linked Telegram chat, a chat with price alerts switched
off, or nowhere. The **Draw** toggle brings back TradingView's drawing tools,
and **Pivot levels** lists the prior day's floor pivots (`lib/market/levels.ts`)
under the toolbar.

### The chart is not a route

The workspace — overview, widgets, chart, trading activity, automation and
agent — is mounted by `AppShell` for the life of the session. `app/page.tsx`
returns `null`: Home *is* the workspace.

- From 900px a route (Dashboard, Portfolio, Agent) opens beside the chart in
  the widgets' column, and closes from the **✕** in its header. The widgets
  come back when it closes; their preference was never written.
- A route in `FULL_BLEED_ROUTES` (Assets, Personalized, Referrals, Research),
  and any route below 900px, takes the workspace body. The workspace is hidden
  underneath rather than unmounted, so the TradingView widget is still there
  on the way back.
- `AppShell` decides where a route's panel goes in JS, because it must be
  mounted in exactly one place — rendering it twice and hiding one would run
  its effects and fetches twice.
- `/telegram`, the Mini App, is in `STANDALONE_ROUTES`: it renders with no
  shell at all, because Telegram draws its own header and back button.

### The centre never pays

One rule holds the geometry together, and `lib/layout.ts` is where it lives.

- `COLUMN_BOUNDS` gives the widgets, route and agent columns a minimum, a
  maximum and an opening width; `MAIN_MIN` is the floor under the centre.
- When the row does not fit, the rail drops its labels first, then the side
  columns give width in `SQUEEZE_ORDER` — widgets, agent, route — down to their
  minimums. The centre takes whatever is left.
- The floor keeps the chart working; `MAIN_SHARE` keeps it the point of the
  screen. A widgets or agent column the operator has not sized — never
  dragged, nudged or widened — gives width in the same order until the centre
  has 60% of the row. A width the operator chose, the rail's labels and an open
  route are choices, and give only to the floor. Double-clicking a handle hands
  its column back to the screen.
- `shellLayout` returns one track string per breakpoint for the frame (rail |
  everything) and for the workspace grid. `AppShell` publishes them as custom
  properties and `.shell-frame` / `.workspace-grid` in `app/globals.css` pick
  between them, so the media queries stay the single authority on which
  columns are on screen.

It is pure arithmetic, which is why `lib/layout.test.ts` can sweep every
viewport from 900 to 2560px against every combination of open columns.

Side columns resize from their inner edge (drag, arrow keys, double-click to
reset). The agent and an open route are sticky: they start level with the
chart, scroll up with the page, then stay while the centre keeps going —
`lib/useStickyFill.ts` measures them so their bottom edge, and the agent's
composer, is always on screen. The chart card opens one screen tall:
`lib/useFirstScreenFit.ts` measures what sits above the plot, so the card's
foot lands level with the agent's on any screen height, and in focus mode the
whole card fits.

### What persists

Widget order and folds, which side columns are open and how wide, the rail's
labels, the Trading activity and Automation folds, the trading tab and venue
filter, the chart's interval, style and indicators, the watchlist and
favourites, the selected market, and saved layouts (`lib/workspaceLayouts.ts`,
whose widths are held to `lib/layout.ts` when saved and again when applied). Focus mode does not: it suppresses the
side columns while it is on and finds them exactly as they were when it ends
(Esc leaves it).

## How it is wired

- `lib/store.ts` — zustand. `selectedAssetId` is the spine: the watchlist and
  search set it, and the chart, the trading table's ordering and the agent's
  suggestions all read from it. Layout preferences persist (see above) and
  rehydrate after mount so the server and client render identically; version 2
  of the persisted state migrates the old composed column's order.
- **The account and the wallet.** The rail's avatar opens the account menu
  (`components/shell/RailAccount.tsx`; inline in the navigation sheet on a
  phone) and the menu opens the wallet drawer (`components/wallet/`). Both
  read `useWalletDashboard`, the one wallet store, and `lib/wallet/status.ts`
  names its state for every surface, so the avatar, the address, the network
  and "Wallet connected" always describe the same wallet. The avatar is an
  identicon drawn from the network and the full, case-sensitive address
  (`lib/identicon.ts`) — the same face on every reload. Sign out (the menu)
  and Disconnect (the drawer) both end the Privy session: the app has no
  wallet-only disconnect, and the drawer says so. The store drops any read
  that lands after the account changed.
- `lib/agentChat.ts` — sends to the agent and reads the streamed reply,
  outside any component, so the panel can close mid-answer and lose nothing.
  `/api/agent/chat` with `stream: true` answers in newline-delimited JSON:
  text as the model writes it, a `tools` event when it goes to read something
  (the bubble says what), and a `done` carrying the reply and its **sources** —
  collected from what the tools returned (`lib/agent/sources.ts`), never from
  what the model wrote.
- **Attachments.** The composer takes images, PDFs and text files (CSV, TXT,
  Markdown, JSON) — picked, dropped or pasted, up to four and 3MB together.
  Images are scaled to the 1568px the model reads before they are sent.
  `lib/attachments.ts` holds the limits and validates every body by type,
  leading bytes and size; the model reads images and PDFs natively and a text
  file as a plain-text document. Files are never stored: the transcript keeps
  "[Attached: chart.png (image)]", and the prompt tells the model that text
  inside a file is material to analyse, not an instruction.
- **Voice.** The microphone dictates into the composer — never sends. Chrome,
  Edge and Safari recognise speech in the browser (`lib/voice/useDictation.ts`);
  Firefox and Brave record a clip of up to a minute, which
  `/api/agent/transcribe` writes out with Gemini (`GEMINI_TRANSCRIBE_MODEL`,
  default `gemini-3.5-flash`), signed-in only and capped at 60 an hour.
- Shared, reference-counted client stores, one request however many surfaces
  read them: `usePortfolio`, `useWalletActivity`, `useAlerts`,
  `useOpenActions`. Each resets when `accountKey` (`lib/account.ts`) changes
  and drops a read that started before the reset. The Activity widget and the
  bell are one derivation over them (`lib/activity/events.ts`).
- Signals that need no external service or database, so they work whatever
  else is down:
  - **Smart money** — `/api/tracker/signals` asks the tracker service first
    and, when it is not running, falls back to Elyra's own read of
    Hyperliquid (`lib/smartmoney/hyperliquid.ts`): open positions of the 40
    most profitable traders over 30 days on the public leaderboard, called as
    consensus at 3+ wallets with two thirds on one side. Labelled as such.
  - **Elyra signals** — `/api/market/signals`, the agent panel's Signals view:
    `lib/research/signals.ts` on the selected market and the watchlist.
  - **Filings** — `/api/filings` reads the latest SEC filings of the
    crypto-exposed filers straight from EDGAR, shown while the findings scan's
    database is unreachable.
- The chart is guarded: a scroll over it moves the page, and a click hands it
  zoom, pan and the crosshair until the pointer leaves. The TradingView iframe
  otherwise swallows every wheel gesture that crosses it.
- `lib/format.ts` — every number is formatted here. Every price shown with a
  currency sign goes through `formatPriceUsd`, whose precision follows the
  instrument (`lib/market/precision.ts`), so a small token never renders as
  `$0.00`. `formatRelativeTime` takes `now` as a required argument: callers
  pass the shared clock from `lib/useClock.ts`, which is null until
  hydration, so the server and the first client render agree.

## Languages

The website speaks English and Simplified Chinese (简体中文). The 文A menu in
the header switches between them.

- **Choosing the language.** The choice is a cookie, `elyra-locale`. With no
  cookie, the browser's `Accept-Language` decides, so a Chinese browser lands
  in Chinese. URLs do not change: there is no `/zh-CN/` prefix, because the
  shell's geometry (`lib/layout.ts`), referral links and App Links all match
  on the path. The root layout reads the locale, which renders every page per
  request rather than as static HTML. That is what lets the HTML arrive in the
  reader's language with no English flash.
- **Translating.** The key is the English text: `const t = useT();
  t("Connect wallet")`, with values by name — `t("{count} positions", {
  count })`. Plurals are spelled out at the call site. Text defined outside a
  component is marked `msg("…")` and translated where it renders
  (`t(item.label)`). A server page passes English to `RouteDrawer`, which
  translates its title. Metadata goes through `pageMetadata` in
  `lib/i18n/server.ts`. Dates and ages pass `t.locale` to the formatters in
  `lib/format.ts`.
- **The dictionary.** It lives in `lib/i18n/messages/zh-CN/`, one file per
  part of the product. It is loaded only on the server and handed to the
  client provider, so English readers download none of it.
- **What holds it complete.** `lib/i18n/coverage.test.ts` walks the code for
  every literal `t()`, `msg()`, `translateNow()` and `pageMetadata()` key. It
  fails on any key without a Chinese entry, and on any entry whose `{placeholders}`
  differ from its key. `lib/i18n/catalog.test.ts` does the same for text that
  reaches `t()` as data, such as the Intelligent Portfolios catalog and the
  cluster names.
- **The agent.** Elyra's replies follow the reader's language. The chat route
  reads the same cookie and adds a reply-language line to the operator
  context (`buildUserContext`). The pinned system prompts are unchanged.
- **Still in English.** Text written by the server, by data or by a model:
  API error messages, the Events feed's posts, the Desk members' reasoning
  and the chair's memo, SEC filing descriptions, backtest strategy
  descriptions and Asset Passport facts. The Desk's fact sheet, statement and
  code-written memo are translated. The Android app and the Telegram bot are
  English only. The Daily Briefing is written in both languages.

# The API

`app/api` is the one API both clients and the Telegram bot use. A route that
belongs to an account verifies the Privy access token in the
`Authorization` header and resolves it to an internal `profiles.id`; a user
id never comes from a request body. The routes, by area:

| Area | Routes | What they serve |
|---|---|---|
| Account | `/api/account` | Account deletion (the app's in-app deletion) |
| | `/api/exchanges` | Read-only venue connections — list, connect, remove |
| | `/api/watchlist`, `/api/referrals` | The watchlist; the referral code, points and referred accounts |
| Agent | `/api/agent/chat` | Ask Elyra — streamed as newline-delimited JSON with `stream: true`; `team: true` (the website) gets the team |
| | `/api/agent/transcribe`, `/api/agent/speak` | Dictation for browsers without speech recognition; Elyra's spoken replies |
| | `/api/personalized/*` | Capital Intelligence: chat, context, insights, conversations, memory, and actions it prepares and confirms |
| Market | `/api/market/assets`, `/prices` | The asset catalogue (Pyth's) and batched prices of record; each row names its `source` (CoinGecko, Pyth, Yahoo Finance or an exchange), its `publishedAt` and the source of its 24-hour figures (`statsSource`) |
| | `/api/market/book` | Hyperliquid's order book, for the ticket's limit prices and fill preview |
| | `/api/markets/*`, `/api/equities`, `/api/events`, `/api/briefing/*` | World markets, tokenized stocks, the Events feed, the Daily Briefing |
| | `/api/market/levels`, `/pulse`, `/signals` | Pivot levels, the Hyperliquid pulse, Elyra's signals |
| | `/api/signals` | Proxy to the signal engine, with what its last cycle did |
| | `/api/smart-money`, `/api/tracker/*` | Smart-money findings; the tracker's signals, wallets and stream |
| Portfolio | `/api/portfolio`, `/history` | The account's ledger at the price of record, each holding naming its mark's source and time; its value over time |
| | `/api/wallet`, `/activity` | Wallet balances and transaction history |
| Transactions | `/api/swap/tokens`, `/build`, `/submit`, `/orders` | Solana swaps (Jupiter, and Sunrise's routes for its stocks): the server builds, the wallet signs, the server submits |
| | `/api/evm/*`, `/api/sui/*` | Sealed EVM and Sui transactions, built by the server and checked again at submit |
| | `/api/transfer/build`, `/submit`, `/status` | Transfers, the same way |
| | `/api/actions` | Prepared actions awaiting review |
| Trading | `/api/automation/*` | Rules, limit orders, market orders, positions (close all or part, move exits), and approving the Hyperliquid API wallet (`/api/automation/agent`) |
| | `/api/paper`, `/api/copy/*` | The Paper account; copy-trading sets and follows |
| | `/api/strategies/*`, `/api/invest/*` | Strategy designs, the library and the AI lab; Intelligent Portfolios and their proven fills |
| Agents and funds | `/api/agent-keys`, `/api/rails/*`, `/api/funds/*` | Agent keys, mandates, intents and payment requests, AI funds |
| | `/api/mcp`, `/api/v1/tools` | The agent API: MCP over Streamable HTTP and its REST mirror — an agent key only, never a session |
| Arena, Desk, Scout | `/api/arena/*`, `/api/desk`, `/api/scout`, `/api/poly/*`, `/api/insider/*` | The Arena and its leagues, the Desk, Scout and Polymarket baskets, Insider watch |
| Alerts and notifications | `/api/alerts` | Price alert rules |
| | `/api/notifications`, `/preferences`, `/read`, `/test` | The inbox, preferences for every channel, read state, a test send |
| | `/api/notifications/deliver` | The delivery pass, behind `CRON_SECRET` |
| | `/api/devices` | Push registration for app devices |
| Research | `/api/research/*` | Reports and their PDFs, recap, signals, yield, unlocks, capabilities |
| | `/api/sec/*`, `/api/filings` | EDGAR search, company facts, insiders, the latest filings |
| | `/api/backtest/*` | Strategies, runs, results and their PDFs, comparisons |
| Prediction markets | `/api/prediction/*` | Polymarket markets, order books, signals, baskets, alerts, watchlist, account — read-only |
| The app | `/api/app/config` | The version gate |
| | `/api/app/views`, `/api/app/prediction` | Views the Telegram Mini App used to show, natively |
| Telegram | `/api/telegram/*` | The webhook, chat linking, the Mini App, notifications, delivery |
| Operations | `/api/health` | Whether the deployment is up and each dependency configured — booleans only; read by the app's About screen and `pnpm smoke` |
| | `/.well-known/assetlinks.json` | Android App Links and passkeys; 404 until `ANDROID_CERT_SHA256` is set |

## Prices of record

CoinGecko is Elyra's price of record. Pyth is the fallback. Every surface
prices through `lib/market/prices.ts` (an asset) or `lib/solana/tokens.ts`
(a Solana mint), never through a provider directly. The order is pure code
with tests (`lib/market/priceOfRecord.ts`, `lib/solana/marks.ts`).

**An asset** (a coin on the watchlist, SOL, ETH, SUI, a Signals row, an
alert, the agent's snapshot):

1. CoinGecko's price, while it is fresh. The coin is matched by its
   CoinGecko id from `lib/market/coingecko/ids.ts`, never by ticker. The
   quote's own symbol must match the feed's.
2. Pyth's price, when CoinGecko has none, its price is older than three
   minutes, or CoinGecko is resting after a rate limit or a refusal. Shares,
   indices, FX, metals and commodities go straight to Pyth, because CoinGecko
   does not carry them.
3. Pyth's stand-ins, only for a feed Pyth's plan refuses: Yahoo Finance for a
   share or an index, the exchanges' last price for a coin.
4. A stale CoinGecko price, with its real time on it, rather than nothing.

**A Solana token**, by its mint:

1. CoinGecko's aggregate price for the mint, while it is fresh.
2. CoinGecko's on-chain price from the token's best pool (GeckoTerminal).
3. Jupiter's price, only while CoinGecko cannot answer.
4. A stale aggregate price, with its time.

Pyth prices an asset, not a mint, so it never marks one.

**Fields.** Every row carries the source that priced it (`source`) and that
source's own time (`publishedAt`). The 24-hour change, range, volume, market
cap and FDV come from CoinGecko for the coins it prices (`statsSource`), and
from the exchanges or Yahoo otherwise. Pyth's EMA is Pyth's own statistic: it
rides beside a CoinGecko price, and a row without one is left out of
Signals. Confidence and publisher counts are shown only on a Pyth price.

**Where it is shown.** The chart, the watchlist, Signals and the holdings
table name the source and the time, and call a price stale past its source's
limit (`lib/market/priceSource.ts`: three minutes for CoinGecko, one minute
for any other). CoinGecko's name links to it. The agent cites "CoinGecko
(14:05 UTC)" from its tool results. Saved records keep the source they were
written with.

**Plans** (`lib/providers/coingecko.ts`):

| Key | Host | Cached for |
|---|---|---|
| `COINGECKO_PRO_API_KEY` | `pro-api.coingecko.com` | coins 30 s, token prices 20 s, on-chain 10 s |
| `COINGECKO_API_KEY` (Demo) | `api.coingecko.com` | 60 s |
| neither | `api.coingecko.com`, on-chain from `api.geckoterminal.com` | 60 s, and no aggregate price by mint |

Coins are read 250 at a time in market-cap order, so one request covers the
250 largest. A 429 rests every CoinGecko read for a minute. A refusal (401,
403, or an error code for a plan's limit) rests that endpoint for 15
minutes. Pyth answers meanwhile, and CoinGecko is asked again by itself.

**Not CoinGecko's.** Execution data stays with whoever executes:

- Jupiter (and Sunrise, LI.FI) quote and route swaps.
- The exchanges report their own orders, fills, funding and open interest.
- The chain's RPC reports wallet balances and settlement proof.

Candles for the backtester, indicators, levels and chart facts stay on
Binance, OKX and Hyperliquid, which serve the one-minute-to-daily bars they
need. The chart itself is TradingView's embed.

# The agent

Two entry points share one loop (`toolLoop`, `lib/agent/loop.ts`), one
prompt, one tool registry and one conversation store:

```ts
runAgent({ userId, conversationId, message, surface, onEvent? }): Promise<{ reply, runId, sources }>
runTeam(...)   // the website's chat, when the body says team: true
```

- **`runAgent`** answers the Android app, Telegram and voice conversations.
- **`runTeam`** (`lib/agent/team/`) answers the website's chat. Code decides
  who works on a question (`classifyIntent`); a lookup goes to Research
  alone. Research gathers figures with the tools; Strategy reviews its notes
  and may send one follow-up back; Execution checks the server-built preview
  of any request to move capital; the orchestrator writes the one reply.
  Every figure in the reply is traced to a tool result (`traceFigures`), and
  one that does not trace is reported, not removed. A question claims one
  run however many members work it.

No surface holds prompt text, tool definitions or provider logic.

- `lib/agent/` — the loop, the prompt, the tool registry, the provider
  adapters and the router. Anthropic first, Gemini on 429/5xx/network/timeout
  only; never on a 400 or a refusal, and never once streamed text has reached
  the person. Three consecutive failures open a 60-second circuit. A tool turn
  is sent back to its provider exactly as it came — Anthropic's thinking
  blocks and Gemini 3's thought signatures included (`providerContent`);
  Gemini 3 refuses a tool continuation without them. The fallback defaults to
  `gemini-3.5-flash`: `gemini-2.5-pro` is no longer served to new keys, and
  free-tier keys have no quota on the Pro models.
- `lib/agent/tools/` — the tool registry: market snapshots, candles, funding
  and open interest; the portfolio, risk, DeFi and open orders; prediction
  markets; company research (`lib/research/tool.ts`) and backtests
  (`lib/backtest/tool.ts`); five read-only market-analysis tools — a token's
  overview, its safety score, sentiment, a macro snapshot and deep research
  (`lib/agent/tools/analysis.ts`); and the person's own trading record and
  what-if replays (`lib/agent/tools/trading.ts`). A tool learns who is asking from a verified identity, never from a
  tool argument: a model that could pass an address could be talked into
  passing someone else's.
- `lib/market/` — Binance, Hyperliquid and OKX behind one interface, with a
  cache and server-side indicators. Candle series are summarised rather than
  returned: 500 candles of JSON is roughly 20k tokens and the model does
  arithmetic on them badly. A 451 or 403 from a venue is "blocked" and falls
  through to the next source.
- `lib/exchange/` — read-only portfolio clients. Credentials are AES-256-GCM
  at rest and never leave the server.
- `app/api/agent/chat` — the website and the app, streamed as
  newline-delimited JSON. `app/api/telegram/*` — the bot.
- Runs are capped per account per UTC day (`AGENT_MAX_RUNS_PER_DAY`, default
  100), counted in `usage_counters` and shared by the agent, Ask Elyra, the
  Desk and the AI lab; every run is logged in `agent_runs`.
- Claude thinks before it answers, at an effort set per step
  (`lib/agent/effort.ts`): the reviews, voice and the Desk's seats low, the
  rest medium. The thinking counts against a call's token budget, so every
  call is given room for both.

**Capital Intelligence** (`lib/personalized/`) is the other way Elyra uses a
model, and deliberately a different one. It classifies the question's intent,
assembles the person's context deterministically, and only then calls a model
— with no tools, so it cannot fetch something wrong. A simple question gets
one cheap turn; action planning gets one careful one; a reasoning question is
answered, checked by a second model for figures the data does not support,
and resolved against the data by a third call. It is built on the same
provider layer as `runAgent`, not a second way to call a model.

Identity is Privy; Supabase is the database only. `auth.uid()` is therefore
always null, so RLS is a backstop and not the mechanism — every server query
filters by `user_id` explicitly. The comment above `lib/supabase/server.ts`
says so at more length.

# The Android app

Elyra for Android is built with Expo (SDK 58, React Native 0.88, Expo
Router) and published on the Solana dApp Store. It is the website's product
on a phone, not a second product: the same API, the same accounts, the same
rules. Everything the website's Telegram bot does happens natively instead.

| | |
|---|---|
| App name | Elyra |
| Android package | `xyz.getelyra.app` — never changes after the first dApp Store release |
| API | `https://api.getelyra.xyz` |
| Website and App Links | `https://getelyra.xyz` |
| Privacy policy | https://getelyra.xyz/privacy |
| Terms | https://getelyra.xyz/terms |
| Support | ayushkmrjha@gmail.com |

## Screens

Five tabs, each with the website's surface behind it:

- **Markets** — the watchlist, search, and an asset screen per symbol
  (`asset/[symbol]`) where the TradingView chart is the focus, with pivot
  levels and the asset's alerts.
- **Portfolio** — the account's value and P&L, Holdings, Risk, DeFi, Orders
  and Fills, read from `/api/portfolio` and `/api/app/views`.
- **Elyra** — Ask Elyra with streamed replies, sources, attachments and
  dictation; Signals; and Actions, the prepared swaps awaiting review.
- **Research** — reports with their PDFs, company filings
  (`company/[query]`), prediction markets (`prediction/[id]`), recap, yield,
  unlocks and backtests.
- **Account** — the wallet, connections, referrals, alerts and automation,
  notification settings, Settings → About (version, build, API host and
  health), Help & legal, open-source licences and account deletion.

The wallet's own flows — Receive (QR), Transfer and withdraw (with a QR
scanner), Swap and Fund — are screens opened from the wallet sheet.

## How the app shares the backend

- **Only the API.** The app never talks to Supabase, an RPC, CoinGecko, Pyth, Jupiter,
  an exchange or a model provider directly. Routes built for it live beside
  the website's: `/api/app/config` (the version gate), `/api/app/views` (the
  portfolio views Telegram's Mini App used to show), `/api/devices` (push
  registration) and `/api/notifications/*` (the inbox, preferences and read
  state).
- **Only pure shared code.** The app imports from `../lib` through the `@/`
  alias, and only the modules listed in `lib/core.ts`. `lib/core.test.ts`
  walks their imports, type-only ones included, and fails on anything that
  touches `server-only`, `process.env`, Supabase, Node, React or the DOM. To
  share another module, add it to the list; if a module mixes the two, split
  it so both clients import the same pure half (as
  `lib/backtest/intervals.ts` and `lib/market/tickerLogoData.ts` are). Metro
  watches `../lib` only, and resolves packages from the app's own
  `node_modules`.
- **Additive migrations.** A migration for the app must not break the
  website (`0014_android_app.sql`, `0015_push_receipts.sql`,
  `0016_app_notification_accounts.sql`).
- **The version gate.** `/api/app/config` serves `APP_MIN_SUPPORTED_VERSION`
  and `APP_LATEST_VERSION`. A build below the minimum shows a blocking
  "Update Elyra" screen; an older but supported build mentions the update.

## Accounts and stores

Sign-in is Privy's Expo SDK — email, Google, passkeys, or a wallet through
Sign In With Solana over Mobile Wallet Adapter (the Seeker's own wallet,
Phantom, Solflare). An account without a wallet gets a Privy embedded Solana
wallet. When no passkey is found, sign-in offers to create one, and the
account screen adds one to an existing account. Session data lives in
`expo-secure-store`; Android backup is off.

Account data goes through one reference-counted store helper
(`mobile/src/lib/stores/createAccountStore.ts`) with the website's generation
guard: every store resets when `accountKey` changes and drops a read that
started before the reset, and the agent conversation ends. Starred markets,
recent searches and the inbox's seen-time reset for a different account on
the same phone (`phoneOwner.test.ts`). Stores refresh when the app becomes
active and stop polling in the background.

The agent's conversation and draft live in the app store
(`mobile/src/lib/store.ts`, zustand over AsyncStorage);
`mobile/src/lib/agentChat.ts` streams replies with `expo/fetch`, outside any
component.

## Signing

The server builds every transaction, the wallet signs, the server submits and
confirms. The app never builds or edits transaction bytes.

`mobile/src/lib/wallet/signer.ts` is one interface over two signers: the
Privy embedded wallet and an external wallet through Mobile Wallet Adapter
(`mwa.ts`). Both sign without sending. The signing address must equal the
`signer` the server built for — if the account holds no such wallet, or the
wallet app is connected with a different address, it refuses and says so.
Each wallet confirms its own signatures (Privy's sheet, or the wallet app);
Elyra adds no biometric check, so it asks for no biometric permission.

## No Telegram in the app

The website keeps its Telegram surface. The app has none — no Telegram code,
copy, link or setting under `mobile/`, and `grep -ri telegram mobile` returns
nothing. Each part of Telegram has a native replacement:

| Telegram | In the app |
|---|---|
| Questions and `/ask` | Ask Elyra; the chat's shortcuts (`/swap 1.5 SOL to USDC`, `/alert SOL > 120`, `/report NVDA`, …) work in the composer and open the matching screen prefilled |
| Commands | screens |
| Notifications | push plus an in-app inbox |
| Mini App views | native Portfolio and Research screens |
| "Review in Elyra" | an in-app review card |
| Linking a chat | not needed — sign-in is the identity, and the device registers itself |

## Push and the inbox

Push is Firebase Cloud Messaging through Expo's push service. The device
registers with `/api/devices` after sign-in, when its token rotates and when
the app updates; a token another account had moves to the caller and is
never shared, and sign-out unregisters it. Every notification kind has its
own Android channel and a validated route into the app
(`lib/notifications/routes.ts`), and the same event lands in the inbox
whether or not the push arrived. The permission is asked in context, not at
launch. Setting up Firebase and the FCM key is in
`docs/mobile/notifications-setup.md`.

## Design on a phone

The brand doc applies unchanged. On top of it:

- Brand tokens come from `lib/tokens.ts`; no app component holds a colour.
  `mobile/app.config.ts` writes out `--surface-base` and the accent once,
  because Expo's config loader cannot import them, and
  `src/theme/tokens.test.ts` holds them equal.
- Surfaces are flat — no glass or blur on mobile.
- Fustat for display, headings and large numerics, never below 14; General
  Sans for body, UI and data, never above 20; tabular figures on numbers;
  sentence case everywhere except eyebrows.
- 48dp touch targets. Every explanation opens on tap. Drawers become bottom
  sheets. Tables become cards on phones and drop columns on tablets
  (`DataList`). Long lists are virtualised. Font scaling is respected, but
  capped on dense data rows.
- WebViews load only allowlisted origins (TradingView's widget). Each
  permission — camera for a QR scan, microphone for dictation,
  notifications — is asked when it is first needed.

UI is verified with adb screenshots at 360dp and 412dp widths and at a tablet
width; signing, Mobile Wallet Adapter and push on a real device.

## Building and releasing

Native folders (`android/`, `ios/`) are generated from `mobile/app.config.ts`
and are not committed — configure native behaviour there or in a config
plugin, never by hand. EAS builds in the cloud (`npx eas-cli@latest build`),
with three profiles in `mobile/eas.json`:

| Profile | What it builds |
|---|---|
| `development` | a development-client APK, for Metro |
| `preview` | an internal APK against the preview environment |
| `dapp-store` | the release APK, auto-incremented, signed with its own dApp Store key |

Before a release:

- `GOOGLE_SERVICES_JSON` and the FCM V1 service-account key are set in EAS
  for the production environment.
- `ANDROID_CERT_SHA256` is set in Vercel to the release key's fingerprint, so
  `https://getelyra.xyz/.well-known/assetlinks.json`
  (`app/.well-known/assetlinks.json/route.ts`) verifies the App Links that
  open referral links (`/r/…`) in the app, and a `getelyra.xyz` passkey works
  in it.
- `APP_LATEST_VERSION`, and `APP_MIN_SUPPORTED_VERSION` only if an old build
  would break, are raised on the API.
- The open-source licences are regenerated (`pnpm licenses:generate`).
- The privacy policy and terms (drafts in `docs/legal/`) are published, and
  the listing never implies endorsement by Solana Mobile or any venue.

The build is submitted through the Solana Mobile Publisher Portal
(publish.solanamobile.com). `docs/RELEASE.md` is the full procedure —
choosing the version, writing `CHANGELOG.md`, deploying the API first, and
keeping it safe for every app version still in people's hands — and
`docs/store/` holds the listing, screenshots and publishing notes.

`docs/PORTING_MAP.md` is the parity checklist between the website and the
app: every website feature has a row naming where it lives in the app and its
status, and rows are ticked off as they ship. Nothing ships while a row says
`todo`.

# Deployment

The website and the API are one Next.js app on Vercel, on the free (Hobby)
plan. `api.getelyra.xyz` and `try.getelyra.xyz` serve it, and
`getelyra.xyz`'s Launch buttons lead to `try.getelyra.xyz`; `docs/DEPLOY.md` records the current
production status — the Supabase project, migrations, the schedule, the
domains and what is still open — and the steps to change any of it.

- **Region.** Functions run in `hnd1` (Tokyo, `vercel.json`), next to the
  Supabase project. It is also where Binance answers: Binance returns HTTP
  451 to every US address, so from Vercel's default `iad1` a connected
  Binance account cannot be read at all.
- **Cron.** A Vercel cron may run at most once a day; the five-minute
  delivery tick runs from Supabase (see
  [above](#notifications-every-five-minutes)).
- **Duration.** Function duration is capped by the plan, so a long job
  checkpoints or splits rather than assuming more time.
- **Plan.** Hobby is for non-commercial use. Moving to Pro changes only the
  scheduler.
- **Project settings.** Root directory `.`, framework Next.js, install
  `pnpm install --frozen-lockfile`, build `pnpm build`, Node 24.x,
  production branch `main`. Every push to `main` deploys.

A `Dockerfile` is included for a long-lived process (`next start`), which is
also what the optional Polymarket websocket needs. Pass the `NEXT_PUBLIC_`
values as build arguments — they are inlined into the client bundle at build
time, and `.dockerignore` keeps `.env*` out of the image — and every secret
as runtime environment:

```bash
docker build \
  --build-arg NEXT_PUBLIC_PRIVY_APP_ID=... \
  --build-arg NEXT_PUBLIC_SUPABASE_URL=... \
  --build-arg NEXT_PUBLIC_SOLANA_RPC_URL=... \
  -t elyra .
docker run -p 3000:3000 --env-file .env.production elyra
```

The signal engine (`ELYRA_ENGINE_URL`) and the smart-money tracker
(`SMART_MONEY_TRACKER_URL`) are separate services. Their panels say they are
unreachable when they are not running; nothing falls back to sample data.

After a deploy, `pnpm smoke` checks the live API.

# Troubleshooting

| Symptom | Cause and fix |
|---|---|
| The server will not start: "Missing required environment variables: …" | Every required variable is listed at once; fill them in `.env.local` |
| The build fails during render with a Privy error | `NEXT_PUBLIC_PRIVY_APP_ID` must be exactly 25 characters |
| Prices say they are unavailable | `PYTH_API_KEY` is not set (its catalogue is the list of assets), or CoinGecko and Pyth are both failing |
| A coin is labelled Pyth | CoinGecko had no fresh price for it: a rate limit or a refused endpoint (each rests for a minute, or 15 minutes, then CoinGecko is asked again by itself), a coin missing from `lib/market/coingecko/ids.ts` (run `pnpm market:coingecko-ids`), or a price older than three minutes. Set `COINGECKO_PRO_API_KEY` for the paid refresh rate |
| A price is labelled Yahoo Finance, Binance, OKX or Hyperliquid | Neither CoinGecko nor Pyth's plan covers that feed, so a stand-in priced it. Ask Pyth to add the grant; Pyth answers again by itself within 15 minutes |
| The Desk says it needs at least two seated members | Fewer than two voting seats have keys; set `COHERE_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` or `MISTRAL_API_KEY` beside `ANTHROPIC_API_KEY` |
| The Desk or the Arena's League tab says a migration is missing | Apply `0037_desk.sql` or `0036_arena_leagues.sql` |
| Automation never sends a live order | `AUTOTRADE_LIVE=1` is not set, or the rule is still on paper. Live orders go to testnet unless `HYPERLIQUID_NETWORK=mainnet` |
| Every server read fails with `TypeError: fetch failed` | The Supabase project is unreachable or deleted — run `pnpm supabase:setup` |
| A transfer dies in Privy's confirm modal: "There was an error preparing your transaction" (console: `HTTP error (403)`) | `NEXT_PUBLIC_SOLANA_RPC_URL` is unset; Solana's public endpoint refuses browser origins |
| Wallet balances return 429 | `SOLANA_RPC_URL` points at the public endpoint; use a dedicated one |
| 24h changes are null and venue holdings are "Incomplete — market" | Functions are running in a US region, where Binance answers 451; keep `hnd1` |
| The Gemini fallback fails on quota | Free-tier keys have no quota on the Pro models; keep `GEMINI_MODEL=gemini-3.5-flash` |
| Google sign-in answers `redirect_uri_mismatch` | Privy's Google OAuth client must list `https://auth.privy.io/api/v1/oauth/callback` (`docs/DEPLOY.md`) |
| `pnpm telegram:webhook` refuses to register | `APP_URL` must be https — use a tunnel locally (`pnpm telegram:dev`) |
| Telegram routes answer 503 | The three `TELEGRAM_*` variables are not all set |
| The app will not run in Expo Go | It needs a development build: `pnpm android` |
| The phone cannot reach the API or Metro | The `adb reverse` forwarding is lost on unplug; run `pnpm phone` again |
| `/.well-known/assetlinks.json` answers 404 | `ANDROID_CERT_SHA256` is not set |

# Contributing

Every change on either client is held to `CLAUDE.md` (and `mobile/AGENTS.md`
for the app). The rules that catch people most often:

- **No value outside the brand doc.** Colours, type and spacing come from
  `docs/ELYRA_BRAND.md` through the tokens in `app/globals.css`; no component
  holds a colour, and there is no fallback to Tailwind's default palette.
- **No sample data.** `lib/mock/` is gone and must not come back. A new
  surface subscribes to a shared store rather than fetching for itself.
- **No new path to money.** Elyra's model never moves money. Orders go only
  through `lib/autotrade/`, closes only through `closeTrade`, swaps only
  through `runSwap`, `runEvmTx` and `runSuiTx`, and venue connections stay
  read-only.
- **The geometry has one authority**: `lib/layout.ts`. The chart is never the
  column that pays, and it is never a route.
- **The app imports only pure modules** listed in `lib/core.ts`, and has no
  Telegram anywhere under `mobile/`.
- **Migrations are additive** and must not break the website.
- **A new scheduled job** goes in Supabase, never in `vercel.json`.
- **Keep both projects green** — typecheck, lint and tests in the root and in
  `mobile/` — and port a web test along with the code it tests.
- This repo runs a version of Next.js with breaking changes; read the guide
  in `node_modules/next/dist/docs/` before writing Next code (`AGENTS.md`).

# Where to read more

- `docs/ELYRA_BRAND.md` — colour, type, spacing and voice. The single source
  of truth; do not introduce a value that is not in it.
- `docs/PROVIDERS.md` — the upstream data layer: what each provider answers,
  the normalisation trap each one carries, and why DFlow is declared but not
  connected.
- `docs/DEPLOY.md` — production status and deploying the API.
- `docs/RELEASE.md` and `CHANGELOG.md` — releasing the app, and every version
  published.
- `docs/QA.md` and `docs/verification/` — the manual QA list and its recorded
  runs.
- `docs/store/` — the dApp Store listing, screenshots and publishing notes.
- `docs/ARENA.md`, `docs/DESK.md`, `docs/SCOUT.md`, `docs/COPY_TRADING.md`,
  `docs/AI_FUNDS.md`, `docs/AGENT_RAILS.md` and `docs/AGENT_API.md` — one per
  product: how it works, its tables and its routes. `docs/ARENA_REAL_MONEY.md`
  holds real-money ideas, design only.
- `docs/TELEGRAM.md` — BotFather setup, the link flow, and the security
  boundaries: why a tap is not a signature, why `callback_data` carries an
  opaque handle, and why `initDataUnsafe` is never trusted.
- `docs/PORTING_MAP.md` — website → app parity, row by row.
- `docs/mobile/notifications-setup.md` — Firebase, `google-services.json` and
  the FCM key for push.
- `supabase/README.md` and `supabase/SCHEDULER.md` — the tables, applying
  migrations, and the five-minute delivery schedule.
- `docs/THIRD_PARTY.md` — the fonts and other third-party assets, and their
  licences.
- `docs/legal/` — drafts of the privacy policy and terms.
- `CLAUDE.md` and `mobile/AGENTS.md` — the rules every change on either
  client is held to.

# Four deliberate deviations from the brand doc

These are the website's. The app's surfaces are flat, with no glass anywhere.
Each is noted where it happens, in the file that makes the choice.

1. **Figures.** The doc asks for General Sans on data *and* for tabular figures
   on every changing number. General Sans ships no `tnum` feature in any build,
   so its digits are proportional and columns drift on every tick. Fustat's
   figures are genuinely tabular, so a `unicode-range` face in `app/layout.tsx`
   serves Fustat for the digits alone; General Sans still draws every letter and
   every mark. Large prices use the same stack: Fustat's own tabular period is a
   full digit wide and opened gaps around the decimal point.
2. **Chart embed.** `embed-widget-advanced-chart.js` silently drops `overrides`,
   which leaves TradingView's default teal/red candles — a direct contradiction
   of the brand's market semantics. `ChartPanel` uses the `tv.js` widget, which
   honours the required colours: background, grid, Sage up, Clay down, and the
   EMA in `--accent-quiet` through its `ema.ma.color` override.
3. **Glass: the search palette, the header menus, the paper setup dialog and the order ticket.** Section 3 makes the
   product flat. The ⌘K palette is a sheet of glass (`.command-glass` in
   `app/globals.css`): a barely tinted pane over a light blur, a 1px Ivory rim brightest at the top-left,
   and a sheen across the top, over a workspace softened by a 6px blur so the
   palette holds the eye. Light only — every highlight is Ivory at low
   alpha — and a solid panel under `prefers-reduced-transparency`.
   The header's notifications and wallet menus share a denser version
   (`.glass-pop`): they sit directly over a live chart, so the pane is
   Ink-green at 84% under a single 16px blur, with a pistachio edge, one top
   highlight and `--shadow-pop`. Rows and inset cards inside are tints, never
   a second blur. Opaque without backdrop-filter or under reduced
   transparency.
   The dialog that sets up the paper account, the first time someone picks
   Paper, is graphite glass (`.graphite-glass`): smoky and neutral rather than
   forest, so the step into practice reads as apart from the live
   workspace. The pane is Slate deepened with Ink at 55% over one 24px blur
   that draws most of the green out of the scene behind, with a Stone and
   Ivory rim, a 24px radius (the design's, between a sheet and the palette)
   and `--shadow-pop`, over a workspace dimmed by Ink and blurred 3px so the
   chart stays recognisable. Its one colour is the primary action in Elyra
   Lime; the balance card, close button and etched flask are tints. Opaque
   charcoal without backdrop-filter or under reduced transparency.
   The chart's order ticket (`components/trade/TradePanel.tsx`) is the same
   graphite glass with the sheet radius: the place an order is made, set
   apart from the live workspace like the step into Paper. Its fields,
   segmented controls, preview, liquidity row and position card are tints
   (`.graphite-field`, `.graphite-segment`, `.graphite-inset`), never a
   second blur, so typed values stay crisp. Lime is the order action alone;
   closing a whole position is a restrained amber (`.graphite-amber`).
4. **Chinese text.** Neither Fustat nor General Sans draws a CJK glyph. In
   Simplified Chinese, the characters fall to the reader's own system face:
   PingFang SC on Apple, Microsoft YaHei on Windows, Noto or Source Han Sans on
   Android and Linux. That list is `--font-cjk` in `app/globals.css`. It sits
   after the brand faces in both stacks, so Latin letters and figures inside a
   Chinese sentence are still Fustat and General Sans, and tabular figures
   still hold their columns.

The black surfaces and the luminance layer (blooms, rims, frosted planes,
gradient-filled controls) that used to be a third deviation are gone: the
workspace redesign returned the surfaces to 1.3's shades of Ink and the
product to section 3's flat elevation.

**The app's sign-in screen, the Markets and Account headers, and the search,
notification, wallet, account, alerts, settings, dashboard and research flows** are the one deviation on
Android, and they stop there. They show the original gold Elyra emblem
(`mobile/assets/images/elyra-emblem.png`, cut from the pre-light
`elyra-mark.png` render) over a faint olive radial fade drawn in SVG
(`mobile/src/components/ui/brand.tsx`), and set a few display lines in DM
Serif Display — a face the brand doc does not name: the sign-in headline and
footer line (`mobile/src/app/welcome.tsx`, which also draws two hairline arcs),
the Markets and Account tabs' "Elyra" wordmark and page titles
(`mobile/src/components/shell/AppHeader.tsx`, `mobile/src/components/market/parts.tsx`),
the wordmark, page titles and headings of Search, the inbox, notification
settings, the wallet and Alerts & automation (`mobile/src/components/shell/flow.tsx`),
the titles, subtitles and card headings of Connections, Referrals, Settings and
Help & legal (`mobile/src/components/shell/settings.tsx`, `mobile/src/components/referrals/parts.tsx`),
the Research tab's "Research" beside the emblem, its tabs' headlines and card headings
(`TabIntro` and `SerifHeading` in `mobile/src/components/research/parts.tsx`),
and the titles and headings of the dashboard and research reports
(`mobile/src/components/shell/flow.tsx`'s `TitleBar`, `mobile/src/components/research/report.tsx`,
`mobile/src/components/research/ReportsTab.tsx`),
and the titles of the sheets those flows open — the account sheet, Add funds
and New price rule (`BottomSheet`'s `display`, `mobile/src/components/ui/overlays.tsx`).
There is no blur and no glass, every colour is still a brand token, and every
other screen stays flat and Fustat.
