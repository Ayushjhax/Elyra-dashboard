/* ---------------------------------------------------------------------------
   Which website features Telegram answers, by command — and which of them
   read a person's own account (or spend their daily AI runs), so answer only
   in a private chat.

   Pure, so /help, the BotFather menu (scripts/set-telegram-webhook.mts) and
   the tests read one list. lib/telegram/features.test.ts fails when the
   menu and this list drift apart.
--------------------------------------------------------------------------- */

export const FEATURE_COMMANDS = [
  ["briefing", "Today's Daily Briefing — /briefing 2026-11-28 for a past day"],
  ["events", "The events feed — /events hacks"],
  ["world", "World markets: which exchanges are open"],
  ["stocks", "Tokenized stocks against the share — /stocks TSLA"],
  ["sentiment", "Fear & Greed, positioning and breadth"],
  ["macro", "S&P 500, Nasdaq, VIX, gold, oil, dollar, 10-year"],
  ["token", "A token's whole picture — /token SOL"],
  ["safety", "A Solana token's safety score — /safety <mint>"],
  ["arb", "Hyperliquid against Binance, net of fees"],
  ["smartmoney", "What top Hyperliquid traders opened — /smartmoney 6h"],
  ["listings", "Official exchange listing announcements"],
  ["polyscan", "Polymarket smart money — /polyscan sports"],
  ["baskets", "Your paper Polymarket baskets"],
  ["scout", "Read a video, post or article — /scout <link>"],
  ["autobuys", "Your Scout auto-buy rules"],
  ["desk", "The AI committee — /desk BTC 24h to convene"],
  ["paper", "Your paper trading account"],
  ["automation", "Your trading rules and open positions"],
  ["funds", "Your AI funds"],
  ["copy", "Copy trading: who you copy"],
  ["arena", "Arena points, puzzle and calls"],
  ["referrals", "Your referral link and points"],
  ["agents", "Agent keys and what is waiting for you"],
  ["invest", "Intelligent Portfolios — /invest ai-leaders"],
  ["strategies", "Strategy library and backtests — /strategies golden-cross SOL"],
  ["record", "Your trading record — /record <rule, strategy or fund>"],
  ["whatif", "Replay your trades with other exits — /whatif <name> sl none"],
  ["deepresearch", "Your saved deep research — /deepresearch 1"],
] as const;

export type FeatureCommand = (typeof FEATURE_COMMANDS)[number][0];

/** A person's own figures, or their daily AI runs: never answered in a group, where someone else could read or spend them. */
export const PRIVATE_FEATURES: ReadonlySet<FeatureCommand> = new Set<FeatureCommand>([
  "baskets",
  "scout",
  "autobuys",
  "desk",
  "paper",
  "automation",
  "funds",
  "copy",
  "arena",
  "referrals",
  "agents",
  "record",
  "whatif",
  "deepresearch",
]);

const ALIASES: Readonly<Record<string, FeatureCommand>> = {
  brief: "briefing",
  news: "briefing",
  event: "events",
  equities: "stocks",
  overview: "token",
  rug: "safety",
  arbitrage: "arb",
  smart: "smartmoney",
  flows: "smartmoney",
  listing: "listings",
  poly: "polyscan",
  read: "scout",
  autobuy: "autobuys",
  committee: "desk",
  bots: "automation",
  rules: "automation",
  fund: "funds",
  league: "arena",
  referral: "referrals",
  agent: "agents",
  rails: "agents",
  portfolios: "invest",
  strategy: "strategies",
  performance: "record",
  replay: "whatif",
  reports: "deepresearch",
  deep: "deepresearch",
};

/** The feature a typed command names, or null when it is not one of these. */
export function featureCommandName(command: string): FeatureCommand | null {
  const name = ALIASES[command] ?? command;
  return FEATURE_COMMANDS.some(([id]) => id === name) ? (name as FeatureCommand) : null;
}
