import type { Region, Src } from "./components/Shot";
import type { Layout } from "./theme";

/* ---------------------------------------------------------------------------
   Every capture the film uses, and where things sit in it.

   Web: the live website (try.getelyra.xyz) on the demo account, 30 Nov 2026
   19:35–19:50 UTC, at a 1920 × 1080 CSS viewport. 2x stills and sequences are
   3840 × 2160; screencasts 1920 × 1080; a capture of part of the page carries
   the CSS rect it covers (`css`). Geometry is in CSS pixels (lib/cam.ts
   converts). Phone: the Seeker's native screen over scrcpy, 19:41–19:53 UTC,
   conformed to the 1200 × 2520 app area (Device redraws the status bar).

   `missing: true` marks a take not shot; the scene draws a slate instead and
   scripts/qc.sh refuses a master that still has one.
--------------------------------------------------------------------------- */

export type Take = Src & { missing?: boolean; note?: string; css?: { x: number; y: number; w: number } };

const web2 = (src: string, extra: Partial<Take> = {}): Take => ({ src: `captures/web/${src}`, w: 3840, h: 2160, ...extra });
const web1 = (src: string, extra: Partial<Take> = {}): Take => ({ src: `captures/web/${src}`, w: 1920, h: 1080, video: true, ...extra });
const phone = (src: string, extra: Partial<Take> = {}): Take => ({ src: `captures/phone/${src}`, w: 1200, h: 2520, video: true, ...extra });

/** The panel clip the Ask takes were shot through (CSS), 2x. */
const PANEL_CLIP = { x: 1412, y: 158, w: 496 };

export const WEB = {
  workspace: web2("w01-workspace.jpg"), // signed in, Elyra at its default width; decision brief: Pivot at $71.1333
  crosshair: web2("w01-crosshair-2x.mp4", { video: true }),
  composerWait: { src: "captures/web/w01-composer-wait-2x.mp4", w: 1140, h: 700, video: true, css: { x: 1333, y: 697.5, w: 570 } } as Take,
  askWorkspace: web2("w02-workspace.jpg"), // Elyra widened with its own control, composer empty
  typing: { src: "captures/web/w02-type-2x.mp4", w: 992, h: 1828, video: true, css: PANEL_CLIP } as Take,
  answer2x: { src: "captures/web/w02-answer-2x.mp4", w: 992, h: 1828, video: true, css: PANEL_CLIP } as Take,
  answer: web2("w02-answer.jpg"),
  backtest1x: web1("w03-backtest-1x.mp4"),
  backtest: web2("w03-backtest-result.jpg"),
  paperSwitch1x: web1("w04-paper-switch-1x.mp4"),
  ticket1x: web1("w04-ticket-1x.mp4"),
  ticket: web2("w04-ticket.jpg"),
  portfolio: web2("w05-portfolio-scrolled.jpg"),
  scout: web2("w07-scout-smart.jpg"),
  scout1x: web1("w07-scout-1x.mp4"),
  desk: web2("w08-desk-memo-in-view.jpg"),
  /** the terminal in the closing composition: the workspace on SOL */
  together: web2("w05-portfolio-scrolled.jpg"),
  /** the desktop chart at the handoff, shot in the same minute as PHONE.sol (19:41:58 UTC) */
  matchChart: web2("w09-match-chart.jpg"),
} satisfies Record<string, Take>;

export const PHONE = {
  sol: phone("p01-sol-chart.mp4"),
  brief: phone("p02-brief.mp4"),
  alert: phone("p03-alert.mp4"),
  research: phone("p05-research.mp4"),
  endScreen: phone("p03-alert.mp4"),
} satisfies Record<string, Take>;

/* CSS-pixel geometry of the live workspace at 1920 × 1080. */
export const GEO = {
  chartFrame: { x: 357, y: 328.5, w: 1162, h: 560 } as Region,
  /** the opening sequence (capture/chart.mjs → w01-geometry.json) */
  crosshair: { N: 176, CLICK: 16, MOVE_FROM: 30, MOVE_TO: 124, from: { x: 1054, y: 541 }, to: { x: 1385, y: 650 } },
  composerForm: { x: 1553, y: 957.5, w: 330, h: 50 } as Region,
  /** the header's account chip: a truncated wallet address, blurred wherever it is in frame */
  walletChip: { x: 1746, y: 10, w: 156, h: 44 } as Region,
};

/* Moments inside each take: seconds on the take's own clock (its .marks.json). */
export const TAKE = {
  /** the 2x panel burst (its own clock; the 1x screencast of that run is not used:
      the burst's clipped screenshots leaked into it). Read from its frames. */
  ask: { send: 0.5, team: 7.4, firstText: 21.7, done: 27.25 },
  backtest: { click: 2.804, result: 4.096 },
  /** the click, and the frame the switch shows Paper (the server's answer, 0.4 s later) */
  paperSwitch: { click: 2.906, flip: 3.33 },
  ticket: { click: 3.022, ready: 5.65 },
  typing: { lead: 12, chars: 121 },
  /** phone takes, from their motion (freezedetect) */
  brief: { swipe1: 2.25, swipe2: 4.8, held: 6.1 },
  alert: { bell: 2.32, padUp: 4.17, padDown: 8.42 },
  research: { held: 1.7 },
};

export const ASK_GEO = {
  composer: { x: 1437, y: 957.5, w: 446, h: 50 } as Region,
  panel: { x: 1420, y: 166.5, w: 480, h: 898 } as Region,
  chart: { x: 331, y: 328.5, w: 1072, h: 560 } as Region,
  /** "Chart level worth watching: the 4H SMA20/50 cluster near $71.1–71.2 — price had
      reclaimed this … but closed back under it today, so it now sits as overhead resistance." */
  line: { x: 1448, y: 746, w: 424, h: 53 } as Region,
  /** "Sources · Pyth · Binance · Alternative.me · Hyperliquid" */
  sources: { x: 1448, y: 916, w: 298, h: 17 } as Region,
  /** the decision brief's nearest level in WEB.workspace: "Pivot at $71.1333" */
  level: { x: 1566, y: 323, w: 304, h: 77 } as Region,
};
export const PAPER_GEO = {
  column: { x: 84, y: 166, w: 400, h: 898 } as Region,
  result: { x: 118, y: 379, w: 333, h: 683 } as Region,
  /** "SOLUSDT · 1d · last 365 days  −15.3%" */
  resultHead: { x: 122, y: 386, w: 326, h: 28 } as Region,
  /** Return −15.3% · Buy and hold −46.7% */
  resultStats: { x: 128, y: 632, w: 310, h: 56 } as Region,
  switch: { x: 1299, y: 14, w: 152, h: 36 } as Region,
  ticket: { x: 720, y: 148, w: 480, h: 784 } as Region,
  /** "Paper account $99,997.50" */
  paperBadge: { x: 742, y: 224, w: 436, h: 42 } as Region,
  /** Take-profit 4 % · Stop-loss 2 % */
  risk: { x: 742, y: 420, w: 436, h: 64 } as Region,
};
export const WIDEN_GEO = {
  column: { x: 84, y: 166, w: 400, h: 898 } as Region,
  /** Holdings: Solana · SOL 100.0% · $15.46 · 0.22 SOL */
  portfolioDetail: { x: 100, y: 640, w: 368, h: 58 } as Region,
  /** Signals: SOL · Opening shorts · 4 wallets · 1 against · $253K */
  scoutDetail: { x: 110, y: 497, w: 356, h: 32 } as Region,
  /** THE DESK 46.8% that it closes higher · members 3 points apart */
  deskDetail: { x: 116, y: 709, w: 336, h: 93 } as Region,
};

/* The match cut (scenes/Hero.tsx): one point the two captures share, the
   pivot row's "P $71.1333", and the scales at which their type agrees
   (desktop 11 CSS px ≈ phone 26 px). */
export const MATCH = {
  /** desktop chart point, CSS px, in WEB.matchChart */
  desktop: { x: 662, y: 330.5 },
  /** the phone's matching point, in its 1200 × 2520 app area */
  phone: { x: 553, y: 688 },
  /** where both land in the frame at the cut */
  at: (L: Layout) => (L.id === "wide" ? { x: L.W / 2, y: 270 } : { x: L.W / 2, y: 400 }),
  /* desktop zoom ÷ phone scale stays 2.4 in both cuts; the vertical frame is
     tighter so the still's signed-out banner (y < 125) stays out of it */
  cutScale: (L: Layout) => (L.id === "wide" ? 0.8 : 0.854),
  desktopZoom: (L: Layout) => (L.id === "wide" ? 1.92 : 2.05),
  /** source seconds of PHONE.sol at the cut, and of PHONE.brief at its first frame */
  phoneStartFrom: 2.0,
  briefStartFrom: 2.0,
};
