import React from "react";
import cues from "../cues.json";
import { ChapterTag, GroundFill, PaneLabel, Split } from "../components/Layout";
import { Shot, type Region } from "../components/Shot";
import { webCam } from "../lib/cam";
import { mix, prog } from "../lib/motion";
import { R, REG, WEB } from "../shots";
import { C } from "../theme";

/* ---------------------------------------------------------------------------
   768–1344 · Research and markets (forest ground).

     768   a real report opened from its list (NVIDIA Q2 FY2027, built from
           SEC filings), then 864 its earnings scorecard
     912   Sentiment · 960 Arbitrage · 1008 Insider watch
     1056  Hero 2: Scout reads an article (the 70 s read compressed) and cuts
           on its graded claims appearing; 1104 the claim's quote lined up
           with the same sentence on the source page
     1152  Scout's smart money, Poly scan, paper baskets and paper auto-buys
     1200  World markets and tokenized stocks
     1248  minor tabs in labelled pairs, one beat each
--------------------------------------------------------------------------- */

const Q = cues.research;
const END = cues.capital.holdings;
const TAG = "Research & markets";
const AREA = { x: 96, y: 150, w: 1728, h: 850 };

export const Research: React.FC<{ f: number }> = ({ f }) => {
  if (f < Q.report || f >= END) return null;
  const beat = 24;
  const pairs = Q.paired;
  return (
    <>
      <GroundFill ground="forest" />

      {/* 768 · the report, opened (source 96 → 240 at 1.5×) */}
      <Split f={f} from={Q.report} to={Q.report + 48} ground="forest" kind="one" area={{ x: 96, y: 150, w: 1728, h: 860 }}
        panes={[{ take: WEB.reportOpen1x, region: R(64, 64, 1856, 1000), label: "Research · Reports", startFrom: 66, rate: 1.25, push: 1.0 }]} />
      <Split f={f} from={Q.report + 48} to={Q.scorecard} ground="forest" kind="one" area={{ x: 96, y: 150, w: 1728, h: 860 }} enter="cut"
        panes={[{ take: WEB.reportOpen1x, region: R(64, 64, 1856, 1000), label: "Research · Reports", startFrom: 126, rate: 0.5, push: 1.03, enterAt: -20 }]} />

      {/* 864 · its scorecard */}
      <Split f={f} from={Q.scorecard} to={Q.sentiment} ground="forest" kind="one" area={{ x: 96, y: 200, w: 1728, h: 760 }} enter="cut"
        panes={[{ take: WEB.report, region: R(72, 300, 1112, 240), label: "Earnings scorecard · built from SEC filings", push: 1.05 }]} />

      {/* 912 · Sentiment: Fear & Greed, positioning and breadth, side by side as the product shows them */}
      <Split f={f} from={Q.sentiment} to={Q.arbitrage} ground="forest" kind="stack" area={{ x: 160, y: 150, w: 1600, h: 860 }} gap={30} stagger={5}
        panes={[
          { take: WEB.sentiment, region: REG.sentimentFG, label: "Sentiment" },
          { take: WEB.sentiment, region: REG.sentimentPos },
          { take: WEB.sentiment, region: REG.sentimentBreadth },
        ]} />

      {/* 960 · Arbitrage */}
      <Split f={f} from={Q.arbitrage} to={Q.insider} ground="forest" kind="one" area={AREA}
        panes={[{ take: WEB.arbitrage, region: REG.arbGaps, label: "Arbitrage · gaps that clear their costs" }]} />

      {/* 1008 · Insider watch, with its own caveat */}
      <Split f={f} from={Q.insider} to={Q.hero} ground="forest" kind="stack" area={AREA} gap={56} stagger={4}
        panes={[
          { take: WEB.insiders, region: REG.insiderBanner, label: "Insider watch" },
          { take: WEB.insiders, region: REG.insiderCard },
        ]} />

      {/* 1056 · Hero 2 */}
      {f >= Q.hero && f < Q.scout && <ScoutEvidence f={f} />}

      {/* 1152 · Scout's other tabs */}
      <Split f={f} from={Q.scout} to={Q.markets} ground="forest" kind="grid" area={{ x: 96, y: 170, w: 1728, h: 830 }} gap={76} stagger={4} labelSize={19}
        panes={[
          { take: WEB.smart, region: R(100, 405, 370, 180), label: "Scout · smart money" },
          { take: WEB.polyscan, region: R(100, 795, 370, 179), label: "Poly scan" },
          { take: WEB.baskets, region: R(96, 330, 380, 184), label: "Poly baskets · paper only" },
          { take: WEB.autobuys, region: R(104, 330, 365, 177), label: "Auto-buys · paper" },
        ]} />

      {/* 1200 · World markets and tokenized stocks */}
      <Split f={f} from={Q.markets} to={Q.paired} ground="forest" kind="row" area={AREA} gap={48}
        panes={[
          { take: WEB.markets, region: REG.marketsNow, label: "World markets" },
          { take: WEB.stocks, region: REG.stocksIssuers, label: "Tokenized stocks", enterAt: Q.stocks - Q.markets },
        ]} />

      {/* 1248 · minor tabs, labelled pairs */}
      <Split f={f} from={pairs} to={pairs + beat} ground="forest" kind="row" area={AREA} gap={48} stagger={3} enter="cut"
        panes={[
          { take: WEB.prediction, region: R(72, 400, 532, 450), label: "Prediction markets" },
          { take: WEB.briefing, region: REG.briefingItems, label: "Daily briefing" },
        ]} />
      <Split f={f} from={pairs + beat} to={pairs + 2 * beat} ground="forest" kind="row" area={AREA} gap={48} stagger={3} enter="cut"
        panes={[
          { take: WEB.recap, region: R(72, 300, 612, 520), label: "Market recap" },
          { take: WEB.signals, region: R(72, 300, 652, 260), label: "Signals" },
        ]} />
      <Split f={f} from={pairs + 2 * beat} to={pairs + 3 * beat} ground="forest" kind="stack" area={AREA} gap={64} stagger={3} enter="cut"
        panes={[
          { take: WEB.yield, region: R(72, 380, 1372, 330), label: "Yield" },
          { take: WEB.unlocks, region: R(72, 250, 1372, 160), label: "Unlocks · its source unavailable" },
        ]} />
      <Split f={f} from={pairs + 3 * beat} to={END} ground="forest" kind="stack" area={AREA} gap={64} stagger={3} enter="cut"
        panes={[
          { take: WEB.backtestResult, region: R(72, 830, 1172, 240), label: "Backtests · against buy and hold" },
          { take: WEB.reportScore, region: R(72, 930, 1112, 130), label: "Filings" },
        ]} />

      <ChapterTag text={TAG} ground="forest" t={f - Q.report} />
    </>
  );
};

/**
 * 1056–1152 · Hero 2. The read: the link goes in and Read is pressed
 * (source 44 → 92 at 2×); a jump past the wait (the read took 70 s) to the
 * moment the graded claims appear (source frame 4277, film 1098); on 1104
 * the cut to Scout's claim beside the source page, the two quotes on one
 * line, each marked where it is quoted.
 */
const ScoutEvidence: React.FC<{ f: number }> = ({ f }) => {
  if (f < Q.evidence) {
    // the link in, Read pressed (the still before the click, then the take from the click),
    // then the jump past the wait to the claims arriving
    const READ = Q.hero + 12; // the half-beat
    const seg = f < READ ? 0 : f < Q.hero + 24 ? 1 : 2;
    const label = "Scout · read a video, post or article";
    const region = R(96, 300, 380, 560);
    return (
      <>
        <GroundFill ground="forest" />
        {seg === 0 && (
          <Split f={f} from={Q.hero} to={READ} ground="forest" kind="one" area={{ x: 96, y: 150, w: 1728, h: 860 }} fill={false}
            panes={[{ take: WEB.scoutReady, region, label, accent: R(114, 622, 338, 32), accentAt: 4, push: 1.0 }]} />
        )}
        {seg === 1 && (
          <Split f={f} from={READ} to={Q.hero + 24} ground="forest" kind="one" area={{ x: 96, y: 150, w: 1728, h: 860 }} enter="cut" fill={false}
            panes={[{ take: WEB.scoutRead1x, region, label, startFrom: 72, rate: 1, push: 1.0, enterAt: -20 }]} />
        )}
        {seg === 2 && (
          <Split f={f} from={Q.hero + 24} to={Q.evidence} ground="forest" kind="one" area={{ x: 96, y: 150, w: 1728, h: 860 }} enter="cut" fill={false}
            panes={[{ take: WEB.scoutRead1x, region, label, startFrom: 4241, rate: 2, push: 1.0, enterAt: -20 }]} />
        )}
      </>
    );
  }
  // the two quotes on one screen line
  const t = f - Q.evidence;
  const L = { r: R(108, 476, 352, 140), s: 2.25, x: 96, y: 0 };
  const Rt = { r: REG.sourcePara, s: 1.3, x: 0, y: 0 };
  const quoteL = 572; // the claim's quote, middle of its two lines (CSS)
  const quoteR = 825; // the source sentence, middle of its two lines (CSS)
  const lineY = 560;
  L.y = lineY - (quoteL - L.r.y) * L.s;
  Rt.y = lineY - (quoteR - Rt.r.y) * Rt.s;
  Rt.x = L.x + L.r.w * L.s + 70;
  const mark = prog(t, 4, 12, "land");
  const pane = (side: typeof L, take: typeof WEB.scoutClaim, label: string, children: (cam: { x: number; y: number; s: number }, w: number, h: number) => React.ReactNode, delay: number) => {
    const w = side.r.w * side.s, h = side.r.h * side.s;
    const cam = { x: side.r.x + side.r.w / 2, y: side.r.y + side.r.h / 2, s: side.s * mix(1, 1.02, prog(t, 0, 48, "lin")) };
    const a = prog(t, delay, delay + 6, "land");
    return (
      <div style={{ position: "absolute", left: side.x, top: side.y, width: w, height: h, opacity: delay === 0 ? 1 : a }}>
        <Shot source={take} cam={webCam(take, cam)} box={{ x: 0, y: 0, w, h }} radius={14} shadow={0.5}>
          {children(cam, w, h)}
        </Shot>
        <PaneLabel text={label} ground="forest" t={t - delay} x={2} y={-40} />
      </div>
    );
  };
  const under = (cam: { x: number; y: number; s: number }, w: number, h: number, seg: Region, key: number) => {
    const x0 = w / 2 + (seg.x - cam.x) * cam.s;
    const y0 = h / 2 + (seg.y + seg.h - cam.y) * cam.s;
    return <div key={key} style={{ position: "absolute", left: x0, top: y0 + 1, width: seg.w * cam.s * mark, height: 3, borderRadius: 2, background: C.lime }} />;
  };
  return (
    <>
      <GroundFill ground="forest" />
      {pane(L, WEB.scoutClaim, "Scout · the claim, graded", () => null, 0)}
      <div style={{ position: "absolute", left: L.x - 18, top: L.y + (556 - L.r.y) * L.s, width: 5, height: 34 * L.s * mark, borderRadius: 3, background: C.green }} />
      {pane(Rt, WEB.scoutSource, "The source · solana.com", (cam, w, h) => [under(cam, w, h, REG.sourceSeg1, 1), under(cam, w, h, REG.sourceSeg2, 2)], 3)}
      {/* the line that ties the quote to its source, outside both captures */}
      <div style={{ position: "absolute", left: L.x + L.r.w * L.s + 8, top: lineY - 1.5, width: (Rt.x - (L.x + L.r.w * L.s) - 16) * prog(t, 6, 14, "land"), height: 3, borderRadius: 2, background: C.green }} />
    </>
  );
};

