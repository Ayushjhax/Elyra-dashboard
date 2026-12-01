// The feature evidence sheet: one row per capability, the real capture it is
// shown from, and the film frames where it reads. Frame ranges come from
// src/cues.json (the cut's own sync points), so the sheet follows the edit.
//
//   node scripts/evidence.mjs   → output/elyra-investor-film/FEATURE-EVIDENCE.{md,csv}
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const C = JSON.parse(fs.readFileSync(path.join(root, "src", "cues.json"), "utf8"));
const OUT = path.resolve(root, "..", "..", "output", "elyra-investor-film");
const A = C.ask, Q = C.research, K = C.capital, S = C.strategy, G = C.agents, X = C.reach, M = C.mobile;
const P = Q.paired;

// [family, capability, how it reads on screen, source media (captures/…), ranges [[from, to]], note]
const rows = [
  ["Terminal and Ask", "Chart: timeframes, indicators, Alerts, Trade", "Full terminal, camera into the chart's controls", "web/i-workspace.png (1 Dec)", [[A.chart, A.watchlist]], ""],
  ["Terminal and Ask", "Pivots and alert entry", "Decision brief: prior-day pivot and its Set alert", "web/i-workspace.png", [[A.signals + 18, A.send]], "Native alert at the pivot: see Seeker rows"],
  ["Terminal and Ask", "Watchlist", "Labelled crop", "web/i-workspace.png", [[A.watchlist, A.send]], ""],
  ["Terminal and Ask", "Signals", "Live signals crop", "web/i-workspace.png", [[A.signals, A.send]], ""],
  ["Terminal and Ask", "Saved layouts", "Workspace settings → the saved \"Research desk\" layout", "web/i-layouts-1x.mp4", [[A.layout, A.chart]], "Layouts are kept in the browser"],
  ["Terminal and Ask", "Trade activity", "Positions, orders and history under the chart", "web/i-workspace.png", [[A.chart, A.chart + 26], [K.venues, K.activity]], ""],
  ["Terminal and Ask", "Sourced market answer", "\"Brief me on SOL\": the team works, the reply streams, its statement and its sources (Pyth, Binance, Alternative.me, Hyperliquid)", "web/i-ask-2x.burst.json → i-ask-film.mp4; web/i-ask-answer.png", [[A.send, A.voice]], "Waiting compressed: 22.7 s of team work in 0.7 s, the reply at about 9×"],
  ["Terminal and Ask", "Hero 1: source chip → originating panel", "The reply's \"Pyth\" chip match-cut to \"Pyth\" in the chart's own footer; both read side by side", "web/i-ask-answer.png", [[A.heroPush, A.voice]], ""],
  ["Terminal and Ask", "Account-aware trade analysis", "\"No SOL position is currently held.\" in the reply; Exposure 0.2200 SOL in the decision brief", "web/i-ask-answer.png; web/i-workspace.png", [[A.hero + 12, A.voice], [A.signals + 18, A.send]], ""],
  ["Terminal and Ask", "Voice", "Voice conversation listening; orders read back and wait for confirmation", "web/i-voice.png", [[A.voice, A.attach]], "Headless fake microphone; nothing spoken was sent"],
  ["Terminal and Ask", "Attachments", "A chart image staged in the composer, not sent", "web/i-attach.png", [[A.attach, Q.report]], ""],

  ["Research and discovery", "Reports and filings", "NVIDIA Q2 FY2027 report opened from its list; earnings scorecard built from SEC filings", "web/i-report-open-1x.mp4; web/i-report.png", [[Q.report, Q.sentiment]], "Generated 1 Dec 06:13 UTC, \"Verified with warnings\""],
  ["Research and discovery", "PDF", "Download PDF on the report", "web/i-report-open-1x.mp4", [[Q.report + 48, Q.scorecard]], "The PDF itself is not opened"],
  ["Research and discovery", "Sentiment", "Fear & Greed, positioning, breadth", "web/i-research-sentiment.png", [[Q.sentiment, Q.arbitrage]], ""],
  ["Research and discovery", "Arbitrage", "Gaps that clear their costs", "web/i-research-arbitrage.png", [[Q.arbitrage, Q.insider]], ""],
  ["Research and discovery", "Insider Watch", "Its caveat and a flagged wallet", "web/i-research-insiders.png", [[Q.insider, Q.hero]], "Public Hyperliquid data"],
  ["Research and discovery", "Prediction markets", "Labelled pair", "web/i-research-prediction.png", [[P, P + 24]], ""],
  ["Research and discovery", "Daily Briefing", "Labelled pair", "web/i-briefing.png", [[P, P + 24]], ""],
  ["Research and discovery", "Market recap", "Labelled pair", "web/i-research-recap.png", [[P + 24, P + 48]], ""],
  ["Research and discovery", "Signals (Research)", "Labelled pair: a quiet market", "web/i-research-signals.png", [[P + 24, P + 48]], ""],
  ["Research and discovery", "Yield", "Labelled pair", "web/i-research-yield.png", [[P + 48, P + 72]], ""],
  ["Research and discovery", "Unlocks", "Labelled pair: the tab's own message", "web/i-research-unlocks.png", [[P + 48, P + 72]], "GAP: the unlock source was unavailable on 1 Dec; shown as the product reports it"],
  ["Research and discovery", "Backtests and comparisons", "SOL RSI(12) backtest against buy and hold", "web/i-research-backtest-result.png", [[P + 72, K.holdings]], "A simulation; negative result shown as produced"],
  ["Research and discovery", "Filings sources", "10-Q and XBRL sources under the report", "web/i-report-scorecard.png", [[P + 72, K.holdings]], ""],
  ["Research and discovery", "World markets", "Right now, Asia-Pacific sessions", "web/i-markets.png", [[Q.markets, P]], ""],
  ["Research and discovery", "Tokenized stocks", "Issuers, primary and secondary markets", "web/i-stocks.png", [[Q.stocks, P]], ""],

  ["Scout", "Source claim check (Hero 2)", "An article read (70 s read compressed); cut on its graded claims appearing; the claim's quote lined up with the same sentence on solana.com", "web/i-scout-read-1x.mp4; web/i-scout-claim.png; web/i-scout-source.png", [[Q.hero, Q.scout]], ""],
  ["Scout", "Smart money", "Cohort signals", "web/w07-scout-smart.png (30 Nov)", [[Q.scout, Q.markets]], ""],
  ["Scout", "Polymarket scan", "A market the most profitable wallets hold, with + Basket", "web/i-scout-polyscan.png", [[Q.scout, Q.markets]], ""],
  ["Scout", "Paper baskets", "Paper only: Elyra places no Polymarket orders", "web/i-scout-baskets.png", [[Q.scout, Q.markets]], "No basket built: empty state"],
  ["Scout", "Auto-buys (paper)", "A new rule's trigger, marked Paper; not saved", "web/i-scout-autobuys.png", [[Q.scout, Q.markets]], ""],

  ["Capital and wallets", "Multichain Portfolio", "Portfolio, six networks, holdings", "web/w05-portfolio.png (30 Nov)", [[K.holdings, K.venues]], ""],
  ["Capital and wallets", "Venues and DeFi", "Venues; positions filter across spot, perps, prediction and DeFi", "web/i-assets.png; web/i-workspace.png", [[K.venues, K.activity]], "No DeFi positions on the demo account"],
  ["Capital and wallets", "Activity", "Capital Accounts activity", "web/i-assets-activity.png", [[K.activity, K.ci]], ""],
  ["Capital and wallets", "Capital Intelligence with account context", "Next-move prompts with Portfolio, preferences and data sources as context", "web/w06-capital.png (30 Nov)", [[K.ci, K.invest]], "Address in the context panel kept out of frame"],
  ["Capital and wallets", "Intelligent Portfolios", "The catalogue and a portfolio's published weights", "web/i-invest.png; web/i-invest-portfolio.png", [[K.invest, K.swap]], ""],
  ["Capital and wallets", "Wallet review (swap)", "0.05 SOL → USDC quoted by Jupiter; Confirm swap not pressed", "web/i-swap-review.png; web/i-swap-quote-1x.mp4", [[K.swap, K.hero]], "Review state only; nothing signed"],
  ["Capital and wallets", "Risk and allocation (Hero 3)", "Capital Accounts' pieces line up, then the full ledger, the camera on the allocation", "web/i-assets.png", [[K.hero, S.rule]], ""],

  ["Strategy and execution", "Strategy Designer", "Buy-when condition; EMA 20 → 9", "web/i-rule-before.png; web/i-rule-after.png", [[C.cold[1], C.cold[2]], [S.rule, S.rule + 36]], "Not saved"],
  ["Strategy and execution", "Risk limits, rules in words", "Stop-loss 5%; the rule as the product words it", "web/i-design-risk.png", [[S.rule + 36, S.library]], ""],
  ["Strategy and execution", "Library", "Labelled", "web/i-strategy-library.png", [[S.library, S.run]], ""],
  ["Strategy and execution", "AI Lab", "Labelled", "web/i-strategy-ailab.png", [[S.library, S.run]], "Not run"],
  ["Strategy and execution", "Labelled backtest", "Run backtest pressed; BTC 4h, last 365 days; \"A simulation… Nothing here places an order\"", "web/i-design-run-1x.mp4; web/i-design-result.png", [[S.run, S.paper]], "A simulation"],
  ["Strategy and execution", "Paper/Live selector", "Live → Paper", "web/w04-paper-switch-1x.mp4 (30 Nov)", [[S.paper, S.ticket]], ""],
  ["Strategy and execution", "Chart order ticket, TP/SL", "Paper account, take-profit 4%, stop-loss 2%, Open paper long (not pressed)", "web/w04-ticket.png (30 Nov)", [[S.ticket, S.hero]], "Unsubmitted"],
  ["Strategy and execution", "Rule → result → risk (Hero 4)", "Three panes joined by a trace on the ground", "web/i-design-risk.png; web/i-design-result.png; web/w04-ticket.png", [[S.hero, S.automation]], ""],
  ["Strategy and execution", "Automation", "Every rule runs on paper", "web/i-automation.png", [[S.automation, S.copy]], ""],
  ["Strategy and execution", "Copy trading", "Elyra's paper sets", "web/i-copy.png", [[S.copy, G.charter]], ""],

  ["Agents and funds", "AI fund charter", "A charter in draft", "web/i-fund-charter.png", [[G.charter, G.limits]], "Never launched"],
  ["Agents and funds", "Fund limits and Paper state", "Halt at drawdown 15%, daily loss 4%; paper capital; Launch on paper", "web/i-fund-limits.png", [[C.cold[3], C.openWorkspace + 48], [G.limits, G.key], [G.heroBeats[1], X.desk]], "Not pressed"],
  ["Agents and funds", "Agent keys, MCP", "\"Investor demo agent · Market data only\"; MCP read-only", "web/i-agentkey-list.png", [[G.key, G.rails]], "Key value blurred in the page before capture; key revoked after filming"],
  ["Agents and funds", "Agents: permissions and requests", "Agents page", "web/i-agents-mandate.png", [[G.rails, G.mandate]], "Key fingerprint blurred"],
  ["Agents and funds", "Mandate", "Asks, per-transaction and per-day limits, assets, end", "web/i-agents-mandate.png", [[G.mandate, G.review], [G.heroBeats[0], X.desk]], "A draft: Grant mandate not pressed"],
  ["Agents and funds", "Request review", "\"Waiting for you\"", "web/i-agents.png", [[G.review, G.hero], [G.heroBeats[2], X.desk]], "GAP: no request exists; empty state"],
  ["Agents and funds", "Audit ledger", "Agent activity", "web/i-agents-audit.png", [[G.review, G.hero]], "GAP: no activity; empty state"],
  ["Agents and funds", "Wallet-signature requirement", "\"Swaps and payments always come to you to sign in your own wallet\"", "web/i-agents-mandate.png", [[G.sign, X.desk]], "Also the swap review and the Seeker's wallet review"],

  ["Forecasts, competition and reach", "Desk vote and memo", "46.8%, members three points apart; the chair's memo", "web/w08-desk-memo-in-view.png (30 Nov)", [[C.cold[2], C.cold[3]], [X.desk, X.calls]], ""],
  ["Forecasts, competition and reach", "Desk members and scored record", "Members; scoreboard; forecasts on record", "web/i-desk-members.png; web/i-desk-scoreboard.png", [[X.desk, X.calls]], ""],
  ["Forecasts, competition and reach", "Arena calls", "Calibration and a new call (points and paper)", "web/i-arena-calls.png", [[X.calls, X.zh]], ""],
  ["Forecasts, competition and reach", "Arena puzzle", "Puzzle #20", "web/i-arena-puzzle.png", [[X.puzzle, X.zh]], ""],
  ["Forecasts, competition and reach", "Arena leagues", "How leagues work", "web/i-arena-league.png", [[X.league, X.zh]], "GAP: the ladder is empty (nobody ranks yet), so it is not shown"],
  ["Forecasts, competition and reach", "English / Simplified Chinese", "The workspace in Chinese", "web/i-workspace-zh.png", [[X.zh, X.telegram]], ""],
  ["Forecasts, competition and reach", "Telegram Mini App", "Its tabs; outside Telegram it asks to be opened from the bot", "web/i-telegram.png", [[X.telegram, X.referrals]], "GAP: shell only outside Telegram"],
  ["Forecasts, competition and reach", "Referrals", "Activation pool", "web/i-referrals.png", [[X.referrals, X.events]], "Referral code kept out of frame"],
  ["Forecasts, competition and reach", "Events", "An AI-posted event with its source", "web/i-events.png", [[X.events, X.impact]], ""],

  ["Native Seeker app", "Markets", "Signals and pulse, live", "phone/n01-markets-raw.mkv (1 Dec)", [[M.reveal, M.chart]], ""],
  ["Native Seeker app", "Asset chart with pivots", "SOL with prior-day pivots", "launch phone/p01-sol-chart-raw.mp4 (30 Nov)", [[M.chart, M.ask]], ""],
  ["Native Seeker app", "Sourced Ask reply", "A brief with Pyth, Binance, Alternative.me, Hyperliquid", "phone/n02-ask-pass-raw.mkv (1 Dec)", [[M.ask, M.account]], ""],
  ["Native Seeker app", "Portfolio with risk and DeFi", "Explore your portfolio: capital accounts, holdings, risk, DeFi", "launch-video-45s captures/04-portfolio-details.png (4 Nov)", [[M.account, M.research]], "The phone account holds nothing; navigation shown"],
  ["Native Seeker app", "Research", "An earnings report and scorecard", "launch-video-45s captures-extra/report-card.png (4 Nov)", [[M.research, M.wallet]], ""],
  ["Native Seeker app", "Wallet review", "Ask, review, sign: nothing is sent until your wallet signs", "launch-video-45s captures-extra/actions2.png (4 Nov)", [[M.wallet, M.alert]], "GAP: no native swap quote (empty wallet)"],
  ["Native Seeker app", "Price alert", "SOL alert at the pivot, inbox delivery", "launch phone/p03-alert-raw.mp4 (30 Nov)", [[M.alert, M.inbox]], "Not saved"],
  ["Native Seeker app", "Inbox", "Notifications, actual state", "phone/n05-inbox.png (1 Dec)", [[M.inbox, M.store]], "Empty: no notifications"],
  ["Native Seeker app", "Solana dApp Store listing", "\"Elyra: Crypto Companion\", Open", "phone/n06-store-raw.mkv; phone/n06-store.png (1 Dec)", [[M.store, C.close], [C.close, 4320]], "Live listing confirmed on the Seeker"],

  ["Close", "End card", "Emblem, workspace and Seeker, Live on Solana dApp Store, official badge, getelyra.xyz", "web/i-workspace.png; phone/n06-store.png; mobile/assets/dapp.png", [[C.close, 4320]], "4.8 s hold"],
];

const tc = (f) => {
  const s = f / 60;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")}`;
};
const ranges = (rs) => rs.map(([a, b]) => `${a}–${b} (${tc(a)}–${tc(b)})`).join("; ");

fs.mkdirSync(OUT, { recursive: true });
const md = [
  "# Elyra investor film · feature evidence",
  "",
  "One row per capability: what reads on screen, the real capture it comes from (under `captures/`), and the film frames (60 fps) where it reads. Web captures are the live website on the demo account; phone captures are the Seeker's own screen. Rows marked GAP note coverage that could not be shown as a populated result.",
  "",
  "| Family | Capability | On screen | Source media | Frames (timecode) | Note |",
  "|---|---|---|---|---|---|",
  ...rows.map(([fam, cap, how, src, rs, note]) => `| ${fam} | ${cap} | ${how} | ${src} | ${ranges(rs)} | ${note} |`),
  "",
];
fs.writeFileSync(path.join(OUT, "FEATURE-EVIDENCE.md"), md.join("\n"));
const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
const csv = ["family,capability,on_screen,source_media,first_frame,last_frame,ranges,note", ...rows.map(([fam, cap, how, src, rs, note]) => [fam, cap, how, src, rs[0][0], rs.at(-1)[1], ranges(rs), note].map(q).join(","))];
fs.writeFileSync(path.join(OUT, "FEATURE-EVIDENCE.csv"), csv.join("\n") + "\n");
console.log(`wrote ${rows.length} rows to ${path.relative(process.cwd(), OUT)}/FEATURE-EVIDENCE.{md,csv}`);
