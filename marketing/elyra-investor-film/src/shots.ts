import type { Region, Src } from "./components/Shot";

/* ---------------------------------------------------------------------------
   Every capture the investor film uses, and the regions it crops to.

   Web: the live website (try.getelyra.xyz) on the demo account, at a
   1920 × 1080 CSS viewport. The `i-` takes were shot for this film on
   1 Dec 2026; the `w0` takes are the launch film's (30 Nov 2026). 2x stills
   are 3840 × 2160 and screencasts 1920 × 1080; a capture of part of the page
   carries the CSS rect it covers (`css`). Regions are CSS pixels.
   Phone: the Seeker's native screen (scrcpy and adb), conformed to its
   1200 × 2520 app area. `n` takes are 1 Dec, `p` the launch film's 30 Nov
   takes, `k` the 4 Nov capture kit (output/launch-video-45s).
--------------------------------------------------------------------------- */

export type Take = Src & { missing?: boolean; note?: string; css?: { x: number; y: number; w: number } };

const w2 = (name: string, extra: Partial<Take> = {}): Take => ({ src: `captures/web/${name}.jpg`, w: 3840, h: 2160, ...extra });
const w1 = (name: string, extra: Partial<Take> = {}): Take => ({ src: `captures/web/${name}.mp4`, w: 1920, h: 1080, video: true, ...extra });
const pv = (name: string): Take => ({ src: `captures/phone/${name}.mp4`, w: 1200, h: 2520, video: true });
const ps = (name: string): Take => ({ src: `captures/phone/${name}.jpg`, w: 1200, h: 2520 });
export const R = (x: number, y: number, w: number, h: number): Region => ({ x, y, w, h });

/** the Elyra panel the Ask burst was shot through (CSS), at 2x */
export const PANEL_CLIP = { x: 1412, y: 158, w: 496 };

export const WEB = {
  // workspace and Ask
  workspace: w2("i-workspace"),
  workspaceFocus: w2("i-workspace-focus"),
  layouts1x: w1("i-layouts-1x"),
  layoutsMenu: w2("i-layouts-menu"),
  askBefore: w2("i-ask-before"),
  askFilm: { src: "captures/web/i-ask-film.mp4", w: 992, h: 1828, video: true, css: PANEL_CLIP } as Take,
  askAnswer: w2("i-ask-answer"),
  voice: w2("i-voice"),
  attach: w2("i-attach"),
  // research and markets
  reportList: w2("i-report-list"),
  reportOpen1x: w1("i-report-open-1x"),
  report: w2("i-report"),
  reportScore: w2("i-report-scorecard"),
  sentiment: w2("i-research-sentiment"),
  arbitrage: w2("i-research-arbitrage"),
  insiders: w2("i-research-insiders"),
  recap: w2("i-research-recap"),
  yield: w2("i-research-yield"),
  signals: w2("i-research-signals"),
  unlocks: w2("i-research-unlocks"),
  backtestResult: w2("i-research-backtest-result"),
  prediction: w2("i-research-prediction"),
  briefing: w2("i-briefing"),
  markets: w2("i-markets"),
  stocks: w2("i-stocks"),
  scoutRead1x: w1("i-scout-read-1x"),
  scoutReady: w2("i-scout-read-ready"),
  scoutRead: w2("i-scout-read"),
  scoutClaim: w2("i-scout-claim"),
  scoutSource: w2("i-scout-source"),
  smart: w2("w07-scout-smart"),
  polyscan: w2("i-scout-polyscan"),
  autobuys: w2("i-scout-autobuys"),
  baskets: w2("i-scout-baskets"),
  // capital
  assets: w2("i-assets"),
  assetsActivity: w2("i-assets-activity"),
  portfolio: w2("w05-portfolio"),
  capital: w2("w06-capital"),
  invest: w2("i-invest"),
  investPortfolio: w2("i-invest-portfolio"),
  swap: w2("i-swap-review"),
  swap1x: w1("i-swap-quote-1x"),
  // strategy and trading
  ruleBefore: w2("i-rule-before"),
  ruleAfter: w2("i-rule-after"),
  library: w2("i-strategy-library"),
  ailab: w2("i-strategy-ailab"),
  designRisk: w2("i-design-risk"),
  designRun: w2("i-design-run"),
  designRun1x: w1("i-design-run-1x"),
  designResult: w2("i-design-result"),
  paperSwitch1x: w1("w04-paper-switch-1x"),
  ticket: w2("w04-ticket"),
  ticket1x: w1("w04-ticket-1x"),
  automation: w2("i-automation"),
  copy: w2("i-copy"),
  // funds and agents
  fundCharter: w2("i-fund-charter"),
  fundLimits: w2("i-fund-limits"),
  agentKeyConnect: w2("i-agentkey-connect"),
  agentKeyList: w2("i-agentkey-list"),
  agents: w2("i-agents"),
  mandate: w2("i-agents-mandate"),
  agentsAudit: w2("i-agents-audit"),
  // forecasts, competition, reach
  desk: w2("w08-desk-memo-in-view"),
  deskConvene1x: w1("w08-desk-convene-1x"),
  deskMembers: w2("i-desk-members"),
  deskScore: w2("i-desk-scoreboard"),
  arenaPuzzle: w2("i-arena-puzzle"),
  arenaCalls: w2("i-arena-calls"),
  arenaLeague: w2("i-arena-league"),
  workspaceZh: w2("i-workspace-zh"),
  telegram: { src: "captures/web/i-telegram.jpg", w: 1170, h: 2532, css: { x: 0, y: 0, w: 390 } } as Take,
  events: w2("i-events"),
  referrals: w2("i-referrals"),
} satisfies Record<string, Take>;

export const PHONE = {
  markets: pv("n01-markets"),
  pulse: ps("n01-pulse"),
  signals: ps("n01-signals"),
  sol: pv("p01-sol-chart"),
  askTop: ps("n02-ask-top"),
  askSources: ps("n02-ask-sources"),
  askPass: pv("n02-ask-pass"),
  account: ps("n04-account"),
  wallet: ps("n04-wallet"),
  portfolio: ps("k-04-portfolio-details"),
  portfolioTop: ps("k-04-portfolio"),
  report: ps("k-pdf1"),
  research: pv("p05-research"),
  actions: ps("k-actions2"),
  alert: pv("p03-alert"),
  inbox: ps("n05-inbox"),
  store: ps("n06-store"),
  store1x: pv("n06-store"),
} satisfies Record<string, Take>;

/* Regions (CSS px) the shots crop to, measured on the captures. */
export const REG = {
  // the route column every page opens in beside the chart
  column: R(84, 166, 400, 898),
  // workspace
  watchlist: R(88, 170, 232, 600),
  liveSignals: R(88, 782, 232, 290),
  chartHead: R(338, 178, 1066, 150),
  chartFooter: R(340, 892, 1064, 30),
  pythFooter: R(350, 901, 340, 18),
  tradingActivity: R(338, 948, 1066, 122),
  decisionBrief: R(1440, 288, 452, 346),
  setAlert: R(1455, 417, 92, 29),
  exposure: R(1452, 588, 300, 28),
  // Ask (1 Dec): the reply's first statement, its account line and its sources
  askStatement: R(1448, 418, 434, 82),
  askHeld: R(1448, 893, 300, 20),
  askSources: R(1448, 914, 304, 22),
  askPyth: R(1504, 915, 32, 20),
  askPanel: R(1420, 167, 480, 898),
  voicePanel: R(1668, 160, 244, 260),
  attachComposer: R(1430, 990, 466, 76),
  // research (full-bleed pages)
  researchTabs: R(84, 160, 1080, 40),
  sentimentFG: R(88, 326, 606, 106),
  sentimentPos: R(704, 326, 594, 106),
  sentimentBreadth: R(1312, 326, 598, 106),
  arbGaps: R(72, 400, 732, 252),
  insiderBanner: R(76, 330, 1072, 40),
  insiderCard: R(76, 588, 662, 330),
  reportHead: R(84, 300, 1840, 70),
  reportScore: R(84, 420, 1840, 110),
  reportScoreTight: R(84, 420, 1000, 110),
  reportSources: R(84, 920, 900, 140),
  backtestResult: R(84, 830, 1840, 240),
  recapTop: R(84, 300, 1840, 130),
  recapBottom: R(84, 520, 1840, 300),
  yieldTable: R(84, 380, 1830, 330),
  signalsQuiet: R(84, 300, 1830, 260),
  predictionList: R(84, 220, 1080, 600),
  // route columns
  briefingItems: R(100, 256, 380, 450),
  marketsNow: R(96, 250, 380, 420),
  stocksIssuers: R(96, 250, 380, 340),
  scoutClaim: R(108, 470, 352, 168),
  scoutQuote: R(114, 556, 340, 32),
  scoutGrade: R(114, 484, 88, 24),
  scoutReadForm: R(100, 315, 370, 300),
  sourcePara: R(626, 786, 676, 140),
  sourceSeg1: R(1052, 795, 238, 26),
  sourceSeg2: R(632, 828, 392, 26),
  smartMoney: R(96, 330, 380, 480),
  polyscan: R(96, 330, 380, 480),
  autobuys: R(104, 325, 365, 330),
  baskets: R(96, 330, 380, 240),
  // capital
  assetsEquity: R(84, 156, 1112, 248),
  assetsAllocation: R(1214, 156, 685, 248),
  assetsRing: R(1234, 239, 98, 95),
  assetsVenues: R(84, 424, 1815, 205),
  assetsHoldings: R(84, 646, 1815, 163),
  assetsActivity: R(84, 646, 1815, 360),
  assetsPage: R(64, 64, 1856, 760),
  portfolioCol: R(96, 300, 380, 470),
  capitalContext: R(1540, 300, 360, 640),
  capitalHero: R(380, 380, 860, 440),
  investAllocation: R(101, 575, 365, 425),
  investBar: R(110, 626, 345, 34),
  swapDialog: R(740, 282, 440, 517),
  swapQuote: R(752, 500, 416, 260),
  // strategy and trading
  ruleCondition: R(110, 545, 365, 355),
  ruleRow: R(118, 700, 360, 125),
  ruleField: R(290, 719, 147, 34),
  library: R(110, 355, 350, 365),
  ailab: R(100, 345, 380, 460),
  designRisk: R(101, 459, 366, 359),
  designWords: R(110, 640, 350, 170),
  designResult: R(118, 396, 332, 630),
  designResultStats: R(118, 700, 332, 230),
  ticketBox: R(1320, 75, 240, 390),
  ticketExits: R(1325, 200, 230, 50),
  automationOverview: R(100, 320, 370, 180),
  copyFirst: R(101, 488, 365, 195),
  copyLeaders: R(101, 430, 365, 630),
  // funds and agents
  fundCharter: R(96, 330, 375, 340),
  fundLimits: R(100, 290, 370, 570),
  fundLossLimits: R(100, 605, 370, 180),
  fundDrawdown: R(112, 645, 166, 56),
  fundLaunch: R(289, 1018, 178, 34),
  fundPaper: R(100, 800, 370, 60),
  agentKeyCard: R(100, 330, 370, 420),
  agentKeyListCard: R(100, 270, 370, 260),
  agentsIntro: R(100, 250, 370, 95),
  agentsWaiting: R(100, 362, 370, 110),
  mandateForm: R(108, 615, 352, 445),
  mandateAsk: R(108, 625, 352, 190),
  mandateLimits: R(108, 745, 352, 70),
  mandateSign: R(108, 945, 352, 75),
  mandateKey: R(100, 586, 132, 20),
  agentsAudit: R(101, 733, 366, 126),
  // forecasts, competition, reach
  deskVote: R(100, 575, 370, 230),
  deskMemo: R(100, 575, 370, 485),
  deskMembers: R(108, 640, 356, 300),
  deskStrategist: R(108, 660, 356, 30),
  deskMarket: R(108, 913, 356, 30),
  deskEarlier: R(108, 500, 350, 95),
  deskScore: R(108, 640, 350, 300),
  arenaPuzzle: R(96, 355, 375, 470),
  arenaCalls: R(96, 720, 375, 300),
  arenaLeague: R(96, 360, 375, 440),
  zhTop: R(84, 0, 1000, 300),
  zhBrief: R(1430, 160, 480, 310),
  telegramTabs: R(0, 0, 390, 130),
  eventsPost: R(100, 400, 370, 400),
  referralsPool: R(1110, 250, 650, 320),
  referralsHow: R(84, 590, 1800, 90),
};

/* Regions on the phone's 1200 × 2520 app area. */
export const PREG = {
  accountAddress: R(150, 880, 560, 90),
  walletAddress: R(110, 650, 300, 90),
};
