@AGENTS.md

# Elyra

`docs/ELYRA_BRAND.md` is the single source of truth for colour, type, spacing
and voice. Do not introduce a value that is not in it, and do not fall back to
Tailwind's default palette.

Every token is declared once in `app/globals.css` — semantic tokens keep the
brand doc's own names, and `@theme inline` aliases them into Tailwind. No
component holds a colour value. The exceptions, and why, are `lib/brand.ts`
and `lib/tokens.ts` — the Android app's mirror of the tokens as values,
which `lib/tokens.test.ts` holds identical to `app/globals.css`.

The surfaces are the doc's dark forest (`--surface-base` is `#101710`, cards
`#182117`, borders `#33402d`), and the product is flat: elevation is surface
value plus a 1px border, the only shadow is `--shadow-pop` on floating
layers, and fills are solid. There is no
glow, bloom, rim or gradient-filled control — the luminance layer that did
those was removed in the workspace redesign. `lib/brand.ts` tracks
`--surface-base`.

The exceptions are glass, in four places only. The search palette
(`.command-glass` in `app/globals.css`) is a sheet of glass over the whole
workspace, its rim and sheen in Ivory at low alpha. The header's two menus —
notifications and the wallet — are forest glass (`.glass-pop`, through
`Popover`'s `surface="glass"`): a denser Ink-green pane with one blur, a
pistachio edge and the one `--shadow-pop`. The paper-trading setup dialog
(`ClaimDialog` in `components/paper/Paper.tsx`) and the chart's order
ticket (`components/trade/TradePanel.tsx`) are graphite glass
(`.graphite-glass`): Slate and Ink over one blur, a Stone and Ivory rim,
over a workspace dimmed and blurred 3px; their one colour is the pale-lime
primary action, and on the ticket the amber of closing a whole position.
Fields, rows and cards inside are tints (`.graphite-inset`,
`.graphite-field`), never a second blur. All four are solid under
`prefers-reduced-transparency` and without backdrop-filter support. Glass does
not spread further — any other floating layer, every other dialog included,
is a flat panel with `--shadow-pop`.

Four deliberate deviations are documented in `README.md` and commented at the
point where they happen: the figures font in `app/layout.tsx`, the chart
embed in `components/panels/ChartPanel.tsx`, the glass (the search
palette, the header menus, the paper setup dialog and the order ticket),
and Chinese text
falling to the system's CJK face (`--font-cjk` in `app/globals.css`).

The website speaks English and Simplified Chinese (`lib/i18n/`, "Languages"
in `README.md`). Every word a person reads goes through the translator:
`const t = useT(); t("English text", { values })` in a component, `msg("…")`
for text defined outside one and translated where it renders, and
`translateNow` only outside render. The key is the English. Plurals are
spelled out, and a value never carries an English word. Every new key gets
its entry in `lib/i18n/messages/zh-CN/` in the same change:
`lib/i18n/coverage.test.ts` fails on a literal key without one, and
`lib/i18n/catalog.test.ts` on catalog text. Never compare against a
translated string; compare the English or the id. The locale is a cookie,
never a path segment. Dates and ages take `t.locale`. A module the Android
app shares takes the translator as an optional last argument that defaults
to English, so the app's text does not change.

The shell's geometry has one authority: `lib/layout.ts`. Every column bound,
the centre's floor and share, and the order columns give up width in are there
and nowhere else, so a width is held to the same rule whether it came from a
drag, a key or a restored workspace. Three rules bind anything new built on it.

- The chart is never the column that pays, and it is never a route. The
  workspace that holds it is mounted by `AppShell` for the life of the
  session. A route opens beside the chart in the widgets' column from 900px;
  a column takes its width from the other side columns, in `SQUEEZE_ORDER`,
  and stops at `MAIN_MIN`. A column the screen is sizing (no stored width)
  also gives, in the same order, until the centre has `MAIN_SHARE` of the
  row — that is what keeps the chart the focus on a laptop — while an
  operator's width, the rail's labels and a route give only to the floor.
  The one exception is an allowlist: a route named in
  `FULL_BLEED_ROUTES` (currently `/assets`, `/personalized`, `/referrals` and
  `/research`, each with its reason commented in `lib/layout.ts`) takes the
  workspace body, and the workspace is hidden — never unmounted — under it.
  Adding to that list is a deliberate decision, not a convenience.
- The media queries in `.shell-frame` and `.workspace-grid` decide which
  columns are on screen, and `shellLayout` returns a track string per
  breakpoint rather than resolving one itself. Never resolve the breakpoint in
  JS to build a grid — the tracks and the items would then have two
  authorities and could disagree.
- The document never scrolls. `[data-workspace-scroll]` under the fixed header
  is the one scroll container, which is what lets the agent and an open route
  stick; `lib/useStickyFill.ts` sizes them so their bottom edge — and the
  agent's composer — is always on screen. Anything sticky goes through it.
  The chart's plot is not sticky; `lib/useFirstScreenFit.ts` measures the room
  the first screen leaves it, so never size it from a fixed estimate of what
  sits above it.

Phones are a first-class screen, and three rules keep them so. A field is
16px on a touch screen (`app/globals.css`) or iOS zooms into it — a module
stylesheet that sizes its fields must keep that. A table with more columns
than a phone holds gives `DataTable` a `card`, rather than hiding its last
columns behind a sideways scroll; between a phone and its full width, its
lower-priority columns drop by container query (`hidden @[52rem]:table-cell`)
and `minWidth` is the sum of the columns that stay. And a tooltip that is the only place a
reason or definition lives is `Tip openOnTap` or an `InfoTip`: Radix's tooltip
never opens on touch, so on a phone that text would be unreachable.

Every price shown with a currency sign goes through `formatPriceUsd` in
`lib/format.ts`, whose precision follows the instrument (`lib/market/precision.ts`)
— a small token must never render as `$0.00` or in exponent notation.

CoinGecko is the price of record, and Pyth is the fallback. Every caller
prices an asset through `lib/market/prices.ts` (`pricesWithStats`,
`pricesForIds`, `pricesForSymbols`) and a Solana mint through
`resolveTokens` (`lib/solana/tokens.ts`), never through a provider directly.
The order is pure and tested (`lib/market/priceOfRecord.ts`,
`lib/solana/marks.ts`):

1. CoinGecko's price while it is fresh (`COINGECKO_STALE_MS`, three
   minutes). A coin is matched by its CoinGecko id
   (`lib/market/coingecko/ids.ts`, generated by `pnpm market:coingecko-ids`),
   and a mint by chain plus address — never by ticker alone.
2. Pyth's price, when CoinGecko has none, is stale or is resting. Shares,
   indices, FX, metals and commodities go straight to Pyth: CoinGecko has no
   equivalent.
3. Pyth's stand-ins, only for a feed Pyth's plan refuses.
4. A stale CoinGecko price, with its real time on it.

A mint is marked by CoinGecko's aggregate price, then its on-chain pool
price, then Jupiter's as the last resort; Pyth never marks a mint. Every row
carries `source` and `publishedAt` (the source's own time), holdings carry
`priceSource` and `pricedAt`, and every place that shows a price names both.
The agent cites them from tool results (`lib/agent/sources.ts`). A saved
record keeps the source it was written with. Pyth's EMA rides beside a
CoinGecko price, and confidence and publisher count are shown only on a Pyth
row. The plan is chosen by key (`COINGECKO_PRO_API_KEY`, then the Demo
`COINGECKO_API_KEY`, then keyless), and a 429 or a refusal rests CoinGecko
(`lib/providers/coingecko.ts`) so Pyth answers meanwhile. Pyth's catalogue
is still the list of assets Elyra knows.

Execution data stays with its source. Jupiter (and Sunrise, LI.FI) quote
and route swaps, the exchanges report their own orders and fills, and the
chain's RPC reports balances and settlement proof. Candles stay on the
exchanges, since the backtester and indicators need bars CoinGecko does not
serve.

Pyth's stand-ins (`lib/market/pyth/standIn.ts`, `standInsForRefused` and
`pricesForLabelledIds`) are Yahoo Finance's free quote for a share or an
index, and the exchanges' last price (`lib/market/router.ts`) for a coin.
Outside the regular session a Yahoo price is the last close and its session
says "closed". A refusal names one feed, and only that feed is remembered as
refused — never the rest of its batch — and forgotten after 15 minutes, so
Pyth answers again by itself once the plan covers it. A timed-out Pyth call
is asked once more before a feed goes blank.

The workspace shows no sample data — `lib/mock/` is gone and must not come
back. Every surface reads the signed-in account through a shared,
reference-counted store (`usePortfolio`, `useWalletActivity`, `useAlerts`,
`useOpenActions`); a new surface subscribes to one of those rather than
fetching for itself. Each resets when `accountKey` (`lib/account.ts`)
changes and drops a read that started before the reset, so one account's
data never lands under the next; the agent conversation ends the same way
(`endConversation`). Signed out, a surface asks to connect; an empty list
means the read succeeded and found nothing.

Actions awaiting review are the stored `prepared_actions` rows, through
`/api/actions`. The only thing the web finishes is a swap, signed in the
person's wallet — in `SwapDialog`, or one leg at a time in an Intelligent
Portfolio's `TradeDialog`, both through `lib/wallet/runSwap.ts`, the one
quote-sign-submit path; nothing else may build its own — and a row becomes
`confirmed` only with that signature. A symbol resolves only through the
allowlist in `lib/trade.ts`; any other token is named by mint
(`fromMint`/`toMint` on `/api/swap/build`), its decimals read from the mint
account (the Asset Passport's `readMint`), refused without
`acknowledgeUnverified`, labelled by its claimed symbol and its address, and
quoted with its live mint controls as warnings. The chat command resolves
symbols only. No bytes reach the wallet until `/api/swap/build` has
simulated Jupiter's transaction with `guardSwap` (`lib/solana/swapGuard.ts`):
it watches exactly the person's accounts the transaction declares (static
keys and lookup-table entries) and refuses unless the sold token falls by no
more than asked, nothing else falls, SOL leaves only for fees (or the amount
sold), no account gains a delegate, owner or close authority, and the
wallet still belongs to the System Program. It fails closed.

Tokenized stocks listed by Sunrise (`lib/sunrise/`, docs.sunrise.xyz) trade
through that same path, not beside it. They are issued through Backpack's
tokenization service and Trek Nexus Markets' trust. A token is Sunrise-listed
only by its mint on Sunrise's own list for `backpack_securities`
(`sunriseEquities`), or by a symbol exactly one of them holds that the
allowlist does not. Its decimals are held to the mint account
(`checkedDecimals`). `/api/swap/build` quotes it across Sunrise's routes
(`previewSunriseSwap`, best signable output) for the session's wallet, the
swap guard simulates the result like any other, and `/api/swap/submit` hands
the signed bytes unchanged to Sunrise's `/v1/execute` (a `sunrise:` quoteRef).
Sunrise's terms exclude US persons, PRC residents and sanctioned
jurisdictions, and its API cannot see where a server-side request comes from.
So every such trade passes `eligibility` (`lib/sunrise/eligibility.ts`) at
build and again at submit: the request's country (`x-vercel-ip-country`,
unknown refused, `RESTRICTED_REGIONS` not a setting), then the person's
confirmation for that trade (`confirmEligible`). They are deliberately not on
the `lib/trade.ts` allowlist, so the chat command, Telegram and Intelligent
Portfolios, which cannot ask that question, never reach them. The swap
dialog lists them only with `?include=sunrise`, and the Android app's
request does not ask for them. An execute whose outcome is unknown is resent
once with the same bytes (`sunriseExecute`), never re-signed. The person is
told to check their wallet, never to sign again. An RFQ route places an order
a market maker fills later. The dialog follows it through `/api/swap/orders`,
which reads only the session's wallet. Sunrise has no mint or redeem API: the
primary market is Backpack Exchange's conversion flow, which Elyra links to
and never claims to perform. Copy follows Sunrise's terms over its docs:
these tokens are not the shares, and redemption is not guaranteed.
`SUNRISE_API_KEY` is issued by Sunrise on request. Without it, the same
issuer's tokens are listed from Jupiter's free verified index
(`backpackStocks`, `lib/providers/jupiterStocks.ts`, chosen by
`stockListing`): only tokens tagged `stocks` and `backpack` that carry the
issuer's freeze authority (`BACKPACK_FREEZE_AUTHORITY`), which the mint
account is held to again before any quote (`checkedDecimals`). They are
quoted by Jupiter through `previewSwap` and the swap guard, ask the same
eligibility question at build, and come back with a `backpack:` quoteRef
so `/api/swap/submit` asks it again before Jupiter gets the bytes.

Tokenized stocks (`/stocks`, `lib/equities/`) is every issuer's tokens in one
list, grouped by the share behind them: Sunrise's, Backed's xStocks and Ondo's
on Solana, and Robinhood's on Robinhood Chain, which are shown read-only.
Each share is priced by Pyth's US equity feed (or its Yahoo stand-in) and
each Solana token by its mint at the price of record. The premium compares one token with one share and says so.

Intelligent Portfolios (`/invest`) are published model portfolios, not
tokens: `lib/invest/catalog.ts` holds the weights, every holding must be on
the swap allowlist in `lib/trade.ts`, and a person buys each holding into
their own wallet. What a portfolio holds is attributed only from proven
fills — `portfolio_fills`, written by `/api/invest/fills` from the chain's own
balance change for a transaction this account's wallet signed — and is held
to the real wallet balance by `heldUnits`. No portfolio's name or copy may
imply a third party designed or endorses it.

Venue connections are read-only by design: a perp, an order or an exchange
balance links to its venue and nothing in `lib/exchange/` places, closes or
cancels one.

The one exception is trading automation (`/automation`, `lib/autotrade/`),
and it is the only code that calls Hyperliquid's `/exchange`. It trades a
person's Hyperliquid perps through an API wallet they approved from their
own wallet — a key that can place and cancel orders and cannot withdraw —
stored encrypted and decrypted only to sign. Its signing is held to the
official SDK's test vectors (`lib/autotrade/hyperliquid.test.ts`); never
change the wire format without them. Every entry carries its take-profit
and stop-loss in the same request, so the exchange holds them between
checks. Setups are read on Hyperliquid's own candles; a short rule runs
its strategy on the mirrored chart (`mirrorCandles`), never on a swapped
entry and exit. Paper fills pay `PAPER_COSTS`. Markets are `PERP_MARKETS` in
`lib/autotrade/rules.ts`: Hyperliquid's own perps (crypto, memecoins) and
trade[XYZ]'s Nasdaq stock perps (`xyz:TICKER`, a HIP-3 builder dex whose
asset ids are 100000 + dex index × 10000 + index, the index read live).
Limit orders (`trading_orders`, `lib/autotrade/orders.ts`) rest on
Hyperliquid's book with TP/SL attached when live, and are filled by the
tick when paper; a fill becomes a position (`origin: "order"`). A person
also trades by hand: a market order (`/api/automation/trade`,
`validateMarketOrder`) goes through the same `openPosition` with its TP/SL,
its row written as `opening` before it is sent, and any open position closes
by hand (`DELETE /api/automation/positions/[id]`, `closeTrade`,
`exit_reason: "closed_by_hand"`, closed only while still `open`). A hand
close may take a part (`?fraction=` 0.25, 0.5 or 0.75, `validateFraction`):
the rest stays open, the part is appended to `partial_closes` and its result
to `realised_partial_usd`, and a remainder below `LIMITS.minSizeUsd` is
taken whole before the order is sent. Live, the remainder's new reduce-only
exits (`placeExits`) are placed before the old ones are cancelled, so a
position is never without its TP/SL; if they cannot be placed, the old ones
stand. Exits move by hand through `moveExits` (`PATCH` on the same route,
`validateExits`): on the right side of a fresh mark, no further from the
entry than `LIMITS` allows an entry, new before old the same way. A fund's
position closes whole and its exits are its manager's. Each entry records
the mid it was sent at (`expected_price`) so its fill is shown against it.
Both hand paths and limit orders pass `accountGate`
(`lib/autotrade/accountGate.ts`) — paused, the day's loss limit, the open
count, one live position per coin.
The chart's Trade button (`components/trade/TradePanel.tsx`) is these same
routes, not another path: a market order, a limit order or the position
controls, for the market on screen when `PERP_MARKETS` has it, and the swap
otherwise. TradingView's embed cannot hand a price out of the chart, so a
limit's price is offered from Hyperliquid's book (`/api/market/book`,
`lib/market/book.ts`), the chart's pivots and the day's range. A backtest
hands a strategy to a new paper rule only as a filled form
(`lib/autotrade/handoff.ts`); nothing is created until the person adds it.
Trade notices go through
`send` in `lib/notifications/deliver.ts` to the inbox, push and Telegram,
and are not subject to alert preferences. The limits in `lib/autotrade/rules.ts` (`LIMITS`, `decide`) bound
every rule and are not settings. Rules start on paper; live orders need
`AUTOTRADE_LIVE=1`, and go to testnet unless `HYPERLIQUID_NETWORK=mainnet`.
The pass runs on the five-minute tick, before delivery, and writes each
position row before its order is sent (`unique (rule_id, signal_at)`), so a
bar never trades twice.

Copy trading (`/automation/copy`, `lib/copy/`, `docs/COPY_TRADING.md`) is
automation too, not another path. A person groups rules into sets
(`trading_rule_sets`) and may share one, shown by Arena handle and never by
wallet. A follow (`copy_follows`) copies a shared set's new entries:
`runCopy` runs on the tick right after `runAutotrade`, sizes each entry with
`copyOrderFor`, and sends it through `openMarketTrade`, so `accountGate`, the
live switch and the follower's key all apply. A copy keeps the leader's
take-profit and stop-loss as prices, is skipped once the price has moved past
the follower's allowance, and is unique on (`copy_id`, `leader_position_id`).
It closes through `closeTrade` when the leader's position closes
(`exit_reason: "leader_closed"`). A set's record is exactly its tagged
positions (`set_id`, written at entry), in returns on margin, never dollars.
A backtest (`simulateRule`) is always labelled as one, never shown as a
record. Elyra's own sets (`lib/copy/house.ts`) are real paper rules owned by
a profile no Privy login can resolve to (`elyra:house`), written from code by
`ensureHouse`. Their record is only what they have traded; never seed,
backfill or invent one. Elyra holds no capital, so they never trade live.

Live and Paper are two accounts side by side (`lib/paper/`,
`components/paper/Paper.tsx`, migration 0032). The header's switch (in the
account menu on a phone) sets `paper_accounts.active`, and every order
surface follows it, never a mode of its own: the chart's ticket, Automation's
Trade now and limit orders. A signal card's Paper trade opens the ticket on
paper whatever the switch shows (`lib/trade/ticketRequest.ts`). A new rule
still starts on paper and goes live only from its own switch, and a copy may
be moved between the two. The paper balance is never stored. It is
`starting_usd` plus the results of the account's paper positions since
`started_at` (`paperFunds`), with AI funds' positions left out. Every paper
order — by hand, a rule's entry, a copy — needs its margin from what is
available (`paperGate` through `accountGate`, and in the engine). A paper
trade without an account makes one with $100,000, and claiming never tops one
up. A reset starts the balance again only while nothing is open on paper.
Voice orders stay paper unless the person says "live".

Market analysis is five read-only agent tools (`lib/agent/tools/analysis.ts`,
arithmetic in `lib/analysis/`):
- `token_overview`: a token's whole picture, or several side by side.
- `token_safety`: a 0–100 score from the mint's on-chain controls and
  Jupiter's audit, holders and liquidity, with Rugcheck's own reading kept
  beside it, never folded in.
- `market_sentiment`: Fear & Greed, perp positioning, relative strength and
  on-chain flows.
- `macro_snapshot`: SPY, QQQ, DIA, the VIX, gold, oil, DXY and the 10-year.
- `deep_research`: gathers all of the above with technicals and saves it.

Both scores travel with every deduction or reading that made them, and the
prompt has the reply show them. Prices come from the price of record
(CoinGecko first), each cited with its source and time. CoinGecko also
supplies market cap, rank, FDV and supply; Jupiter's token index supplies a
Solana token's holders, liquidity, flows and authorities; Yahoo supplies the
macro series Pyth lacks. A mint not on Elyra's verified list reaches the
model by address only: its claimed name, symbol and creator-set links are
withheld (`withheld`). Deep research's facts are saved to `market_reports`
(0033). The web chat route attaches the finished reply when the run used
it, and the agent's Research tab lists them. The composer's slash commands
work on the website through `webShortcut`, on top of the shared
`lib/agent/shortcuts.ts`. Follow-up chips under an analysis reply come from
the question (`lib/agent/followUps.ts`), never the reply. None of these
tools is on the agent-API allowlist: `deep_research` writes to the owner's
account.

Elyra's agent reads a person's own trading record back through two tools,
`trading_record` and `trading_what_if` (`lib/agent/tools/trading.ts`), both
read-only. A record is a book (`lib/autotrade/books.ts`): a rule, every rule
running a strategy, an AI fund, the hand-placed market or limit orders, or
all of them. It is found by the name the person used, and a name that fits
several books returns them as choices, never a guess. A rule holds no
capital, so its capital is derived from its trades (`capitalRecord`): the
margin open, less what closed trades had earned. The first day's peak is the
initial capital, and each later new peak is an addition. An AI fund's capital
is its real deposits (`fundCapital`). A what-if replays each closed trade on
Hyperliquid's own candles (`replay`) with the exits asked for, and isolated
liquidation is the backstop a missing stop leaves. When one candle spans two
exits, the worse is taken. Live testnet trades are left out, and the replay
reports how many recorded stops and take-profits it reproduces. Its
assumptions travel with the result (`notes`) and the prompt has the reply
state them: no capital limit, every later entry as it happened, fees
counted, and funding over the extra time held estimated separately.
`lib/autotrade/review.ts` holds the arithmetic and is pure.

Strategies (`/strategies`, `lib/strategies/`) are trading rules as data: a
`StrategyDesign` is entry and exit condition groups over a closed set of
operands (prices, SMA, EMA, RSI, MACD, Bollinger, Donchian, ATR %, % change,
stochastic, volume, numbers) and risk limits, checked by `validateDesign`
whoever wrote it — the designer, the library (`lib/strategies/library.ts`) or
the AI. One interpreter (`designStrategy`) runs every design through the
backtest engine on Binance spot candles (`runDesigned`), with the catalogue's
execution and costs; stops, targets and time limits are the engine's
`config.risk`, checked inside each bar, stop first when a bar spans both, and
absent for catalogue strategies, whose results they do not change. A design's
rules are described by code (`describeDesign`), never by the model. The AI
lab (`generateStrategies`) asks the model only through the
`propose_strategies` tool whose schema is the vocabulary, claims one
`claimAgentRun`, drops any proposal `validateDesign` refuses, keeps the
model's summary only if it `staysOnFacts` against the design's own numbers,
and backtests what survives before the person sees it. Nothing in it trades.

Insider watch (Research's Insider watch tab, `lib/insider/`) flags fresh
Hyperliquid wallets whose first trade is big, from Hyperliquid's public data
only. `runInsiderScan` runs on the tick: its candidates are leaderboard
accounts whose all-time volume sits inside the last day (then the last week,
to catch up), each judged once by `assess` and recorded in `insider_wallets`
by address — first activity at most `maxSetupHours` before the first perp
trade, and a first-hour bet of at least `minBetUsd`. `INSIDER_RULES` are
constants, not settings. Where the entry sat in the week before is read from
Hyperliquid's hourly candles after any redenomination (`rangeTiming`) and
shown, never scored, and how the bet has gone since is the live mid,
whichever way it went. Every sentence is code's (`lib/insider/words.ts`); a
flag is a pattern, never called proof or an accusation. Its notifications are
the website's only: a watch (`insider_watches`) makes the bell show the
wallets flagged after it was set, at or above its size and found within
`notifyWithinHours` of the first trade, plus a browser notice while a tab is
open if the person allows it (`lib/insider/desktop.ts`). Nothing reaches the
inbox, push or Telegram, the app has none of it, and nothing in it trades.

Research's Arbitrage and Sentiment tabs are observations, read live and
never acted on. Arbitrage (`lib/research/arbitrage.ts`, `arbitrageMath.ts`)
compares Hyperliquid's liquid perps with Binance's spot and perps net of
base-tier taker fees; nothing in Elyra trades a gap or places an order on
Binance. A shared ticker is not proof of a shared asset: a Binance price is
compared only when its spot pair traded in the last day and it sits within
`SAME_ASSET_MAX_GAP_PCT` of Hyperliquid's (`sameAsset`), so a different
token under the same ticker or a delisted pair's last price is left out
rather than shown as a gap. Sentiment (`lib/research/sentiment.ts`, `sentimentMath.ts`) shows the
Fear & Greed Index, funding positioning and breadth side by side, with no
blended score.

Workspace layouts (`lib/workspaceLayouts.ts`) hold only what the operator
could set by hand, and every width in one passes `clampColumn` when it is
saved and again when it is applied — `lib/layout.ts` stays the one
authority, and no layout sizes the chart.

World markets (`/markets`, `lib/markets/`) prices every exchange from Pyth
(or its Yahoo stand-in) in its own currency, through its own symbol read (`worldCatalogue`), since
the main catalogue keeps dollar feeds only. Session hours and holidays come
from the schedule Pyth publishes for one feed per exchange
(`lib/markets/schedule.ts`), never a table kept here. A market whose local
feeds are not live is shown through funds and New York listings, labelled
as such; it fills in by itself when Pyth turns its region on. The change is
against the previous close (`changeFor`, `range=1d`) and is a dash where
Yahoo has none.

Events (`/events`, `lib/events/`) is a feed only Elyra's AI posts to; people
like, save and share. Hacks are DefiLlama's record (`api.llama.fi/hacks`),
read live, never copied; other history is the reviewed list in
`lib/events/history.ts`, each with a source. `runEvents` posts on the tick
only when there is something — a new hack, an 8% move in BTC/ETH/SOL, an
anniversary — each written from facts through `writeFromFacts`, once
(`post_key` is unique).

The Daily Briefing (`/briefing`, `lib/briefing/`) is ten developments a day,
in English and Simplified Chinese. A development is only ever something a
source published: a story from the newsrooms in `OUTLETS`, read live from
their RSS; a vote in a DAO in `SNAPSHOT_SPACES`; or a hack in DefiLlama's
record. The model chooses among those candidates and words them. It never
adds a development, and every line is held to its own candidate's facts by
the same guard as `writeFromFacts`. A line that fails is replaced by the
source's own headline and standfirst. The Chinese is held to the same facts,
with exact 万/亿 and month conversions derived by code
(`lib/briefing/guard.ts`); a line that fails shows in English. A `$TICKER`
leads an item only when the facts name the coin and Pyth lists it, and a
source link is attached by code, never by the model. "And more" (movers,
Kamino stablecoin yields, signals) is computed by code. The keycap emoji are
in the copied text only; the page draws its numbers in the brand's figures.
It is written once a day by `/api/briefing/run`, which `pg_cron` calls after
00:00 UTC (`0027_daily_briefing.sql`). It is a job of its own, never a step of
the five-minute tick, and `day` is unique, so a day is written once.

The model thinks before it answers, and the thinking counts against
`maxTokens`. A budget of a few hundred tokens can be spent before any text,
which returns nothing and falls back. Give a model call room for both.

Outside AI agents reach Elyra through agent keys (`lib/agentApi/`,
`docs/AGENT_API.md`): MCP at `/api/mcp` (Streamable HTTP, stateless, tools
only) and a REST mirror at `/api/v1/tools`. Exposure is an allowlist in
`lib/agentApi/tools.ts`, never the whole registry, and nothing on it writes
— except the rails below, which only ASK, and an AI fund's tools, which act
only inside the fund's charter.
Market tools run with no account; account tools only for a key created with
that scope, reading the owner's addresses from their profile. A key is
stored as a SHA-256 only, shown once, revocable, and held to a per-minute
and a daily cap (`claim_agent_key_call`). These routes accept an agent key
and nothing else — never a session.

Agent rails (`/agents`, `lib/rails/`, `docs/AGENT_RAILS.md`) are the
permissioned path between agents and money. A key's owner grants it a
mandate (`agent_mandates`, `validateMandate`); the `rails_` tools are listed
only to a key with a live one, and only the kinds it grants. Every ask is an
intent, normalised (symbols through `lib/trade.ts`; a payment request's
payee and amount from the request, never the agent), priced, its payee
screened (`screenAddress`, OFAC SDN read live, fail closed), decided by
`decideIntent` and recorded. A swap or a payment is always signed by the
person in their own wallet — a payment's transfer is built from the intent
(`buildPayment`) — and becomes `executed` only on the chain's proof
(`confirmIntent`); a perp order runs through `openMarketTrade`
(`lib/autotrade/trade.ts`, shared with the Automation page) on approval, or
at once when the mandate sets `auto_perps`. Elyra holds no wallet key, and
an agent's memo is text, never acted on or put in a notice. Every event —
mandates, intents, decisions, settlements — goes through `appendLedger` into
`rails_ledger`, a per-person SHA-256 chain (`lib/rails/ledger.ts`) the
database cannot fork; never write to it any other way. Payment requests are
Solana Pay requests with a reference key, settled from the chain by
`checkRequest` (on read and on the tick, `runRails`), with a public pay page
at `/pay/[id]` (a standalone route).

AI funds (`/funds`, `lib/funds/`, `docs/AI_FUNDS.md`) are autonomous funds
over the person's own capital: the person writes a charter (`validateCharter`,
`FUND_LIMITS` in `lib/funds/policy.ts` — not settings), an agent key is the
manager, and Elyra is the administrator and risk officer. A key manages one
open fund and sees the `fund_` tools only while it does. Every order is held
to the charter by `checkOrder` on a fresh mark, then goes out through
`openMarketTrade` tagged with `fund_id` (so it also passes `accountGate`);
every close through `closeTrade` (`lib/autotrade/close.ts`, the one close
path). A fund's book is exactly its tagged positions plus its flows; returns
are per unit (`lib/funds/accounting.ts`), so capital moving in or out never
reads as performance. Every fund is born on paper; live is reached only by
graduating (`graduationCheck`, then `liveRefusal` and the Hyperliquid account
value, failing closed), which closes the paper fund and opens a live one, so
a live record never holds paper results. Capital is an allocation, never a
transfer: nothing is pooled and Elyra holds no key that can withdraw.
`runFunds` runs on the tick right after the automation pass: it marks each
fund, ledgers closes made elsewhere, seals each day's closing NAV, halts and
flattens a fund at its drawdown limit, and closes out a wind-down. Every
status change is a compare-and-set on the status it expects. Every event goes
through `appendLedger`; a manager's note is sealed by hash, shown as its
text, and never acted on or put in a notice.

Arena (`/arena`, `lib/arena/`, `docs/ARENA.md`) is points and paper only:
nothing in it moves money, and points cannot be bought or cashed out
(real-money ideas are design only, in `docs/ARENA_REAL_MONEY.md`). Labels,
settlements and ratings are computed by code; the model only writes around
those facts through `writeFromFacts`, which discards any reply carrying a
number the facts do not. Scores reward calibration (Brier), never volume,
size or leverage. A call is append-only and its receipt is SHA-256 over the
statement and the server's time; it settles on Hyperliquid's one-minute
close for its minute, or is void. `runArena` runs on the tick after the
trading pass, capped per run (`REVIEW_CAP`, `SETTLE_CAP`, `CARD_CAP`). A
person is shown by handle or not at all, never by wallet. Leagues
(`lib/arena/league.ts`) are fantasy sport played with markets: a snake draft
where each market has one holder per league, rounds scored on Hyperliquid's
daily opens (cached in `arena_market_opens`), a table and a champion — no
buy-in, no prize, nothing staked. A run-out pick is made by whichever
request comes first; a round settles in the tick only
(`LEAGUE_SETTLE_CAP`), so each result is written and announced once. The
ladders rank the puzzle rating and calls' Brier score, never profit. The
Trades tab's ticket is paper only: it posts `mode: "paper"` to
`/api/automation/trade`.

Scout (`/scout`, `lib/scout/`, `lib/poly/`, `docs/SCOUT.md`) reads any
YouTube video, post on X or article and grades every claim by evidence. It
runs on free sources only: Gemini Flash's free tier and public data. A
video is read by Gemini from its address, a post through X's public embed,
and an article by `fetchPage`, which checks every resolved address and
redirect hop and never fetches inside a network. A site that blocks servers
is read through Gemini's URL context instead (`copyPage`, labelled
`page_copy`).

The model only lists claims, each with its quote. A claim is kept only when
its quote is in the source (`quoteFound`), and every number must pass
`staysOnFacts`. The grade is code's (`gradeOf`):

- who speaks comes from the fetched host or the author X reports, never from
  the text;
- a hedged quote is speculation;
- a listing claim is confirmed only by Bybit, OKX or Upbit's own feed, and
  only by the exchange the claim names.

The smart-money check reads the leaderboard cohort's public fills
(`lib/scout/flows.ts`), counted by wallet.

Auto-buys (`runScoutTick`, on the tick after insider watch) fire only on
code-detected signals: a cohort flow, or an official listing. A read never
triggers one. Each fire is written first, and a rule acts on a coin at
most once per UTC day for each trigger (unique on rule and signal key). The
order goes out through `openMarketTrade`. Rules are paper unless the person
chooses live.

Poly scan and Poly baskets read Polymarket's Data API v2 and Gamma. Baskets
are paper only: entries walk the ask, values walk the bids. Elyra places no
Polymarket orders.

Wallets are read on seven networks: Solana; the account's one EVM address on
Ethereum, Base, Arbitrum, BNB Chain and Robinhood Chain (`lib/evm/`,
`EVM_CHAIN_KEYS`, chain ids 1, 8453, 42161, 56 and 4663 — BNB Chain's gas
coin is BNB, so a gas coin is `EVM_CHAINS[chain].nativeSymbol`, never "ETH");
and the account's Sui wallet (`lib/sui/`), a Privy embedded wallet created
at sign-in. Anything Solana-specific asks `onSolanaWallet`
(`lib/portfolio/chain.ts`), Sui `onSuiWallet`, never `venue === "wallet"`,
which every chain's holdings share; a surface that lists networks uses
`WALLET_NETWORKS` and `networkName`. Intelligent Portfolios stay
Solana-only. Each chain is its own `WalletScope` (`evmScopeId`,
`suiScopeId`), and a wallet holding names its scope by `scopeId`. Counted
tokens are an allowlist, verified by construction: `lib/evm/tokens.ts` (each
address read back from its contract) and, on Robinhood Chain, Robinhood's
stock-token registry (`lib/evm/stockTokens.ts`). Anything else an indexer
finds (`lib/evm/discover.ts`) is shown unverified and never priced or
counted; on Sui the list is `lib/sui/tokens.ts`, by full coin type. A stock token is priced at Pyth's `Equity.US.<T>/USD` times its
on-chain `uiMultiplier`, never through the crypto ticker lookup; only a
ticker Pyth has no feed for falls back to Robinhood's own token quote. It
carries `marketSymbol: null` so no crypto venue is asked for its 24h change
or candles. The node's chain id is checked on every read.

Sends, approvals and swaps on those chains go through
`lib/wallet/runEvmTx.ts`, the one EVM sign-submit path; nothing else may
build its own. The server builds every transaction with every field fixed
and seals it (`lib/evm/tx.ts`); Privy's embedded EVM wallet signs it without
broadcasting; `/api/evm/submit` refuses it unless the seal is fresh, the
signer is the session's address and destination, value, calldata, chain and
nonce match what was built. External EVM wallets are read, not signed for.
Swaps are quoted by LI.FI and held to the request by `checkLifiQuote` —
output to the session's address — with exact-amount approvals only. A listed
token is named by symbol; any other by contract, read from the chain by
`readEvmAsset` and refused without `acknowledgeUnverified`.
Robinhood Stock Tokens are not swappable, by symbol or by contract: they are
securities Robinhood says may not be sold to U.S. persons, and Elyra cannot
check eligibility (`lib/evm/swap.ts`). Stocks trade as Solana's xStocks and
Ondo tokens and as trade[XYZ] perps instead. EVM history comes from an
indexer (`lib/evm/activity.ts`: Alchemy when the RPC is one, else Blockscout
on Ethereum); a chain that cannot be read is named in the activity
response's `notes`.

Sends and swaps on Sui go through `lib/wallet/runSuiTx.ts`, the one Sui
sign-submit path. The server builds the bytes (`lib/sui/tx.ts`), simulates
them and seals them; Privy's embedded Sui wallet signs only the 32-byte
Blake2b hash of the intent message (`signRawHash`); `/api/sui/submit`
refuses it unless the seal is fresh, the sender is the session's Sui
address, a public key that derives to that address is found
(`suiPublicKeyFor`) and the signature verifies, then executes. A swap is
LI.FI's, held to the request by `checkLifiSuiQuote` and then by its own
simulated balance changes (`checkSuiSwap`) before anyone signs. Sui is read
in the app but not yet signed for there.

Price alerts (`/api/alerts`) stay alerts: a price rule tells the person; it
never trades. Where a crossing goes — Telegram, muted, or nowhere — is said
where the rule is set.

AI safety. Elyra's own model reads and writes words; it never moves money —
outside agents act only through the rails and AI funds, each held to the
person's mandate or charter, never through Elyra's model. No tool in its
registry places an order or builds a transaction, and a prepared action is rebuilt by
the server from live state (`lib/personalized/actions.ts`), never taken from
model output. The only tools that change anything — creating and deleting a
prediction alert — run only when the operator's own message this turn asks
(`operatorAskedFor`, `ToolContext.operatorMessage`); an outside agent's key
has no message, so nothing changes. Text Elyra did not write is data: both
system prompts say so (pinned by `lib/agent/prompt.test.ts`), an unverified
token reaches a model by address only, never by its claimed name, and a
model-supplied ticker is held to `TICKER` in `lib/agent/tools/args.ts`. No
reply links anywhere the operator did not give it: the web renders replies as
text, Telegram links only `LINKABLE_HOSTS` and prints any other destination
in full, and `writeFromFacts` — the Events feed, Arena cards, the markets
brief — discards a reply carrying a link or a domain the facts do not hold.
Every model run for a person claims `claimAgentRun` (`lib/agent/quota.ts`),
one durable daily cap shared by the agent and Ask Elyra.

The Desk (`/desk`, `lib/desk/`, `docs/DESK.md`) seats models from several
labs on one committee: Anthropic's (Opus chairs and does not vote), Cohere,
Gemini, and OpenAI-compatible hosts such as Groq, OpenRouter, Mistral and
OpenAI. A seat is filled only when its key is set. It forecasts one question
the market settles, and its output is words, a probability and a record:
nothing in `lib/desk/` trades. Members read one code-built fact sheet, and a
member that cites a number not on it is flagged and its reasoning withheld.
They see each other only anonymised ("Member A"). The vote is pooled by code,
weighted by each seat's Brier record (`desk_seat_stats`), and every forecast
is scored at settlement on the tick. A session claims `claimAgentRun` and
one of `DESK_RUNS_PER_DAY`. Cohere and the OpenAI-compatible adapters are
text-only: they refuse tools and attachments, never drop them.

The agent's conversation, its in-flight request and the composer draft live in
the store, and `lib/agentChat.ts` sends and reads streamed replies outside any
component. The panel is mounted as a column from 1280px and as a drawer below,
so nothing it needs may live in component state — staged attachments
included (`composerAttachments`, never persisted). A reply's sources come from
the tool results (`lib/agent/sources.ts`), never from the model's text.

The website's chat is answered by a team (`runTeam`, `lib/agent/team/`):
Research gathers figures with the tools, Strategy reviews Research's notes
and may send one `FOLLOW_UP` back, Execution checks the server-built
preview (`planPreparedAction`) for a request to move capital, and the
orchestrator writes the one reply. Code allocates by `classifyIntent` — a
lookup goes to Research alone — builds the shared board (saved rules from
`listMemories`, outcomes from open actions and closed automation positions),
and traces every figure in the reply to a tool result (`traceFigures`),
reporting rather than removing what does not trace. A question claims one
run however many members work it. Every role prompt is the standing prompt
plus a role (pinned by `lib/agent/team/prompts.test.ts`); members' notes
reach other members fenced as data; Strategy and Execution have no tools.
Only a body with `team: true` gets the team — the web sends it; Telegram and
the Android app stay on `runAgent`. Both share `toolLoop`
(`lib/agent/loop.ts`) and the conversation's storage
(`lib/agent/conversation.ts`).

Attachments are checked by `validateAttachments` in `lib/attachments.ts`
wherever a body carries them — type, leading bytes, count, size — and are
never written to the database. Dictation only fills the composer; nothing
it hears is sent without the person pressing send.

A voice conversation (`components/agent/VoiceMode.tsx`, `lib/voice/`) is the
one place speech is sent by itself: the person starts and ends it, the
microphone is off while Elyra speaks, three silent turns pause it, and
closing the panel ends it. Each finished utterance is first read by
`parseVoiceCommand` (`lib/voice/command.ts`) — code, never the model. An order
becomes a ticket, filled with the chart ticket's defaults where unsaid
(`TICKET_DEFAULTS`), checked by `validateMarketOrder`, read back aloud, and
placed only through the chart ticket's own routes after the person confirms:
a spoken "confirm" may place paper only (`voiceMayConfirm`); live money needs
a tap; a swap opens `SwapDialog` prefilled, to be signed there. Anything else
is a question for the single agent (`team: false`, for a sooner reply) sent
with the persona's id (`voice`), which adds `spokenReplyInstruction` to the
run's context — an id from `VOICE_PERSONAS`, never text from the body. A
persona is a voice and a manner, never different facts or powers. Replies
are spoken through `/api/agent/speak` (Gemini's streamed TTS, raw PCM played
as it arrives; signed in, a persona from the list, capped per piece and per
minute) or the browser's own voice, after `toSpeakable` drops tables, code,
links and addresses. `lib/voice/speaker.ts` is the one speaker on the page,
so nothing talks over anything else.

`formatRelativeTime` and `formatDayGroup` take `now` as a required argument —
pass the shared clock from `lib/useClock.ts`, never `Date.now()` in render.

# The Android dApp (`mobile/`)

Elyra also ships as an Android app, built with Expo and published on the
Solana dApp Store. It lives in this repo and shares its backend.

| | |
|---|---|
| App name | Elyra |
| Android package | `xyz.getelyra.app` — never changes after the first dApp Store release |
| API URL | `https://api.getelyra.xyz` (this Next app; same Vercel project as the website) |
| Website domain | `https://getelyra.xyz` — referral links and Android App Links |
| Support email | ayushkmrjha@gmail.com |
| Privacy policy | https://getelyra.xyz/privacy |
| Terms | https://getelyra.xyz/terms |

**Layout.** Build prompts may name a separate folder. In this repo:
- `apps/mobile` is `mobile/`.
- `apps/api` is this Next app's `app/api` and `lib/`.
- `packages/core` is the pure modules in `lib/`, imported by the app through
  the `@/` alias.

`mobile/` is a standalone Expo project with its own package.json, lockfile,
lint and tests. The web's tsconfig, eslint and vitest exclude it, and
`.vercelignore` keeps it out of the web upload. Metro watches the repo root
so the app can import shared code. The app may import only the modules listed
in `lib/core.ts`. `lib/core.test.ts` walks their imports, type-only ones
included, and fails on anything that touches `server-only`, `process.env`,
Supabase, Node, React or the DOM. To share another module, add it to that
list. If a module mixes the two, split it so the web and the app import the
same pure half (as `lib/backtest/intervals.ts` and
`lib/market/tickerLogoData.ts` are).

**Same backend, same accounts.** The app uses this repo's API, so it uses the
same Supabase database and the same Privy app as the website. A person has
the same login, embedded wallet, alerts, conversations, referrals and
connections on both. A migration for the app is additive and must not break
the web. The app talks only to the API — never to Supabase, an RPC, Pyth,
Jupiter, an exchange or a model provider directly.

**No Telegram in the app.** The website keeps its Telegram surface. The app
has none: no Telegram code, copy, link or setting under `mobile/`, and
`grep -ri telegram mobile` returns nothing. Everything Telegram does happens
in the app instead:
- questions → Ask Elyra;
- commands → screens;
- notifications → push plus an in-app inbox;
- Mini App views → native screens;
- "Review in Elyra" → an in-app review card.

Server code shared by both keeps one source of truth for each rule. For
example, delivery claims each event once and then fans out per channel
(Telegram for a linked chat, push and the inbox for an app device), and
notification preferences apply to every channel.

**Vercel is on the free (Hobby) plan.**
- A Vercel cron may run at most once a day; a more frequent schedule fails
  the deploy. The five-minute delivery tick runs from Supabase pg_cron +
  pg_net instead (`supabase/migrations/0013_delivery_schedule.sql`,
  `supabase/SCHEDULER.md`). A new scheduled job goes there, never in
  `vercel.json`.
- Function duration is capped by the plan, so a long job checkpoints or
  splits rather than assuming more time.
- Hobby is for non-commercial use. Moving to Pro changes only the scheduler
  note above.

**App rules.** Every rule above applies to the app. These are specific to it:
- **Signing.** The server builds every transaction, the wallet signs, the
  server submits and confirms. The app never builds or edits transaction
  bytes. The signing address must equal the address the server built for.
  There are two signers behind one interface: the Privy embedded wallet, and
  an external wallet through Mobile Wallet Adapter.
- **Shared stores.** Built on one reference-counted store helper with the
  generation guard and the `accountKey` reset. They refresh on AppState
  "active" and stop polling in the background.
- **Design.** Brand tokens come from `lib/tokens.ts`; no app component holds
  a colour.
  Surfaces are flat: no glass or blur on mobile. Use the brand's type roles
  and tabular figures.
- **Touch.** 48dp touch targets. Any explanation opens on tap. Drawers become
  bottom sheets. Tables become cards on phones and drop columns on tablets.
  On an asset screen the chart is the focus.
- **Secrets.** No secret in the bundle: only public `EXPO_PUBLIC_` values (the
  Privy app ID and client ID, the API URL). Session data lives in
  expo-secure-store.
- **Device boundaries.** WebViews load only allowlisted origins (TradingView's
  widget). Each permission is asked in context.
- **Store policy.** In-app account deletion, and the privacy policy and terms
  linked in the app. Never imply endorsement by Solana Mobile or any venue.
- **Versions.** Read the docs for the installed Expo, Privy and Mobile Wallet
  Adapter versions before using their APIs.
- **Verification.** Verify on an Android emulator, and on a device for
  signing, MWA and push.
- **Type.** Fustat for display, headings and large numerics, never below 14.
  General Sans for body, UI and data, never above 20. Sentence case
  everywhere except eyebrows.
- **Lists and scaling.** Long lists are virtualised. Font scaling is
  respected, but capped on dense data rows.
- **Read the installed docs first.** Expo: `docs.expo.dev/llms.txt`. Privy:
  `docs.privy.io/llms.txt`. Solana Mobile: `docs.solanamobile.com/llms.txt`.
  Next.js: `node_modules/next/dist/docs`. Never code these APIs from memory.
- **Checks.** Keep both projects green: the web's `pnpm typecheck`,
  `pnpm lint` and `pnpm test`, and the same scripts in `mobile/`. Port a
  web test along with the code it tests.
- **Screenshots.** UI is verified with adb screenshots at 360dp and 412dp
  widths and at a tablet width.
- **Porting map.** `docs/PORTING_MAP.md` is the checklist for parity with the
  website. Tick rows off as they ship.
