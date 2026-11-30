import type { Region, Src } from "./components/Shot";

/* ---------------------------------------------------------------------------
   Every capture the investor film uses, and the regions it crops to.

   Web: the live website (try.getelyra.xyz) on the demo account, 30 Nov–1 Dec
   2026, at a 1920 × 1080 CSS viewport; 2x stills are 3840 × 2160 and
   screencasts 1920 × 1080; a capture of part of the page carries the CSS
   rect it covers (`css`). Regions are CSS pixels. Phone: the Seeker's native
   screen (scrcpy and adb), conformed to its 1200 × 2520 app area.
--------------------------------------------------------------------------- */

export type Take = Src & { missing?: boolean; note?: string; css?: { x: number; y: number; w: number } };

const w2 = (name: string, extra: Partial<Take> = {}): Take => ({ src: `captures/web/${name}`, w: 3840, h: 2160, ...extra });
const w1 = (name: string, extra: Partial<Take> = {}): Take => ({ src: `captures/web/${name}`, w: 1920, h: 1080, video: true, ...extra });
const ph = (name: string, extra: Partial<Take> = {}): Take => ({ src: `captures/phone/${name}`, w: 1200, h: 2520, ...extra });
const R = (x: number, y: number, w: number, h: number): Region => ({ x, y, w, h });

/** the Elyra panel clip the Ask bursts were shot through (CSS), 2x */
export const PANEL_CLIP = { x: 1412, y: 158, w: 496 };

export const WEB = {
  workspace: w2("i-workspace.jpg"),
  workspaceFocus: w2("i-workspace-focus.jpg"),
  layouts1x: w1("i-layouts-1x.mp4"),
  layoutsMenu: w2("i-layouts-menu.jpg"),
  askBefore: w2("i-ask-before.jpg"),
  ask2x: { src: "captures/web/i-ask-2x.mp4", w: 0, h: 0, video: true, css: PANEL_CLIP } as Take, // dims set in prepare
  askAnswer: w2("i-ask-answer.jpg"),
  voice: w2("i-voice.jpg"),
  attach: w2("i-attach.jpg"),
  report: w2("i-report.jpg"),
  reportScore: w2("i-report-scorecard.jpg"),
  reportOpen1x: w1("i-report-open-1x.mp4"),
  sentiment: w2("i-research-sentiment.jpg"),
  arbitrage: w2("i-research-arbitrage.jpg"),
  insiders: w2("i-research-insiders.jpg"),
  recap: w2("i-research-recap.jpg"),
  yield: w2("i-research-yield.jpg"),
  signals: w2("i-research-signals.jpg"),
  unlocks: w2("i-research-unlocks.jpg"),
  backtests: w2("i-research-backtests.jpg"),
  prediction: w2("i-research-prediction.jpg"),
  briefing: w2("i-briefing.jpg"),
  markets: w2("i-markets.jpg"),
  stocks: w2("i-stocks.jpg"),
  scoutRead: w2("i-scout-read.jpg"),
  scoutRead1x: w1("i-scout-read-1x.mp4"),
  scoutSource: w2("i-scout-source.jpg"),
  polyscan: w2("i-scout-polyscan.jpg"),
  autobuys: w2("i-scout-autobuys.jpg"),
  baskets: w2("i-scout-baskets.jpg"),
  assets: w2("i-assets.jpg"),
  assetsActivity: w2("i-assets-activity.jpg"),
  capital: w2("w06-capital.jpg"), // Capital Intelligence with account context (30 Nov)
  invest: w2("i-invest.jpg"),
  investPortfolio: w2("i-invest-portfolio.jpg"),
  swap: w2("i-swap-review.jpg"),
  portfolio: w2("w05-portfolio-scrolled.jpg"), // the Portfolio column (30 Nov)
  ruleBefore: w2("i-rule-before.jpg"),
  ruleAfter: w2("i-rule-after.jpg"),
  library: w2("i-strategy-library.jpg"),
  ailab: w2("i-strategy-ailab.jpg"),
  backtest: w2("w03-backtest-result.jpg"), // the strategy backtest (30 Nov)
  backtest1x: w1("w03-backtest-1x.mp4"),
  paperSwitch1x: w1("w04-paper-switch-1x.mp4"),
  ticket: w2("w04-ticket.jpg"),
  automation: w2("i-automation.jpg"),
  copy: w2("i-copy.jpg"),
  fundCharter: w2("i-fund-charter.jpg"),
  fundLimits: w2("i-fund-limits.jpg"),
  agentKeyConnect: w2("i-agentkey-connect.jpg"),
  agentKeyList: w2("i-agentkey-list.jpg"),
  agents: w2("i-agents.jpg"),
  mandate: w2("i-agents-mandate.jpg"),
  desk: w2("w08-desk-memo-in-view.jpg"), // the Desk's SOL session (30 Nov)
  deskMembers: w2("i-desk-members.jpg"),
  arenaPuzzle: w2("i-arena-puzzle.jpg"),
  arenaCalls: w2("i-arena-calls.jpg"),
  arenaTrades: w2("i-arena-trades.jpg"),
  arenaLeague: w2("i-arena-league.jpg"),
  workspaceZh: w2("i-workspace-zh.jpg"),
  telegram: { src: "captures/web/telegram.jpg", w: 1170, h: 2532, css: { x: 0, y: 0, w: 390 } } as Take,
  events: w2("i-events.jpg"),
  referrals: w2("i-referrals.jpg"),
} satisfies Record<string, Take>;

export const PHONE = {
  markets: ph("n01-markets.mp4", { video: true }),
  signals: ph("n01-signals.png"),
  pulse: ph("n01-pulse.png"),
  sol: ph("p01-sol-chart.mp4", { video: true }),
  askTop: ph("n02-ask-top.png"),
  askSources: ph("n02-ask-sources.png"),
  askPass: ph("n02-ask-pass.mp4", { video: true }),
  account: ph("n04-account.png"),
  wallet: ph("n04-wallet.png"),
  research: ph("p05-research.mp4", { video: true }),
  alert: ph("p03-alert.mp4", { video: true }),
  inbox: ph("n05-inbox.png"),
  store: ph("n06-store.png"),
  store1x: ph("n06-store.mp4", { video: true }),
} satisfies Record<string, Take>;

/* Regions (CSS px) the shots crop to, read from the captures. */
export const REG = {
  // the route column every page opens in beside the chart
  column: R(84, 166, 400, 898),
  // Ask (the brief, 1 Dec): its first statement and its sources line
  askStatement: R(1448, 418, 424, 92),
  askSources: R(1448, 912, 300, 20),
  askPyth: R(1500, 912, 34, 20),
  pythFooter: R(330, 1046, 420, 22),
  // the Desk's members, converging
  deskStrategist: R(108, 660, 356, 30),
  deskMarket: R(108, 913, 356, 30),
  deskMembers: R(108, 640, 356, 300),
  // the fund's limits (a draft)
  fundLossLimits: R(101, 625, 365, 155),
  fundDrawdown: R(114, 667, 158, 32),
  fundLaunch: R(289, 1018, 177, 32),
  fundRiskHeader: R(101, 255, 365, 60),
  // strategy library, automation, copy trading, a model portfolio
  libraryCard: R(110, 460, 345, 255),
  automationOverview: R(102, 310, 364, 195),
  automationExecution: R(291, 368, 160, 56),
  automationLimits: R(102, 515, 364, 355),
  copyLeaders: R(101, 430, 365, 630),
  copyFirst: R(101, 488, 365, 195),
  investAllocation: R(101, 575, 365, 425),
  investBar: R(110, 626, 345, 34),
  // Capital Accounts (full-bleed)
  assetsHeader: R(84, 84, 390, 46),
  assetsEquity: R(84, 156, 1112, 248),
  assetsAllocation: R(1214, 156, 685, 248),
  assetsRing: R(1234, 239, 98, 95),
  assetsVenues: R(84, 424, 1815, 205),
  assetsHoldings: R(84, 646, 1815, 163),
  assetsPage: R(64, 64, 1856, 760),
};
