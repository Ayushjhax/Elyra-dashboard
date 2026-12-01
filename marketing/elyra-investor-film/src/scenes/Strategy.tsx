import React from "react";
import cues from "../cues.json";
import { Accent, ChapterTag, Full, GroundFill, PaneLabel, Split, type Box } from "../components/Layout";
import { Shot, type Region } from "../components/Shot";
import { webCam } from "../lib/cam";
import { k, mix, prog } from "../lib/motion";
import { R, REG, WEB, type Take } from "../shots";
import { C } from "../theme";

/* ---------------------------------------------------------------------------
   1728–2304 · Strategy and trading (deep forest ground).

     1728  the designer's entry condition; 1740 its fast average 20 → 9
     1764  risk limits and the rule in words
     1800  Library and AI lab
     1872  Run backtest pressed (the hit), the result, labelled a simulation
     1944  the account switched to Paper (1968), then 2016 the chart's order
           ticket on the paper account, its take-profit and stop-loss
     2112  Hero 4: rule, result and risk control on three beats, joined by a
           lime trace drawn on the ground between them
     2184  Automation (paper only) · 2232 Copy trading (paper sets)
--------------------------------------------------------------------------- */

const S = cues.strategy;
const END = cues.agents.charter;
const TAG = "Strategy & execution";
const AREA = { x: 96, y: 160, w: 1728, h: 840 };
const FLIP = S.rule + 12;

export const Strategy: React.FC<{ f: number }> = ({ f }) => {
  if (f < S.rule || f >= END) return null;
  return (
    <>
      <GroundFill ground="deep" />

      {/* 1728 · the condition, then 1740 its period changes */}
      <Split f={f} from={S.rule} to={FLIP} ground="deep" kind="one" area={AREA}
        panes={[{ take: WEB.ruleBefore, region: R(110, 545, 365, 355), label: "Strategy designer · buy when", push: 1.0 }]} />
      <Split f={f} from={FLIP} to={S.rule + 36} ground="deep" kind="one" area={AREA} enter="cut"
        panes={[{ take: WEB.ruleAfter, region: R(110, 545, 365, 355), label: "Strategy designer · buy when", accent: REG.ruleField, accentAt: 20, enterAt: -20, push: 1.02 }]} />

      {/* 1764 · risk limits and the rule in words */}
      <Split f={f} from={S.rule + 36} to={S.library} ground="deep" kind="one" area={AREA}
        panes={[{ take: WEB.designRisk, region: R(110, 470, 352, 340), label: "Risk limits · rules in words", accent: R(116, 528, 108, 34), accentAt: 8 }]} />

      {/* 1800 · Library and AI lab */}
      <Split f={f} from={S.library} to={S.run} ground="deep" kind="row" area={AREA} gap={48} stagger={10}
        panes={[
          { take: WEB.library, region: REG.library, label: "Library" },
          { take: WEB.ailab, region: REG.ailab, label: "AI lab" },
        ]} />

      {/* 1872 · Run backtest (click on the hit; source 143 → 221 at 3.25×, then the result scrolls in) */}
      <Full f={f} from={S.run} to={S.run + 12} take={WEB.designRun1x} startFrom={143} rate={6.5} keys={[k(S.run, 600, 743, 1.6)]} />
      <Full f={f} from={S.run + 12} to={S.paper} take={WEB.designRun1x} startFrom={221} rate={2.94} keys={[k(S.run + 12, 600, 743, 1.6), k(S.run + 48, 520, 660, 1.78, "io"), k(S.paper, 515, 655, 1.82, "lin")]} />

      {/* 1944 · Live → Paper (the flip at source 200 lands on 1968) */}
      <Full f={f} from={S.paper} to={S.ticket} take={WEB.paperSwitch1x} startFrom={176} keys={[k(S.paper, 1380, 208, 2.6), k(S.ticket, 1380, 220, 2.5, "lin")]}>
        {(cam, b) => <Accent cam={cam} box={b} region={R(1376, 15, 74, 34)} t={prog(f, S.paperClick + 4, S.paperClick + 12, "land")} pad={5} />}
      </Full>

      {/* 2016 · the order ticket, on the paper account: TP/SL */}
      <Full f={f} from={S.ticket} to={S.hero} take={WEB.ticket} keys={[k(S.ticket, 962, 540, 1.3), k(S.ticket + 18, 962, 450, 2.05, "land"), k(S.ticket + 60, 962, 470, 2.05, "lin"), k(S.hero, 962, 610, 1.95, "io")]}>
        {(cam, b) => (
          <>
            <Accent cam={cam} box={b} region={R(744, 228, 438, 42)} t={prog(f, S.ticket + 16, S.ticket + 24, "land") * (1 - prog(f, S.ticket + 40, S.ticket + 46, "lin"))} pad={5} />
            <Accent cam={cam} box={b} region={R(744, 425, 438, 62)} t={prog(f, S.ticket + 40, S.ticket + 48, "land")} pad={5} />
          </>
        )}
      </Full>

      {f >= S.hero && f < S.automation && <Trace f={f} />}

      <Split f={f} from={S.automation} to={S.copy} ground="deep" kind="one" area={AREA}
        panes={[{ take: WEB.automation, region: R(100, 320, 370, 400), label: "Automation · every rule runs on paper", accent: R(290, 365, 162, 57), accentAt: 9 }]} />
      <Split f={f} from={S.copy} to={END} ground="deep" kind="one" area={AREA}
        panes={[{ take: WEB.copy, region: R(101, 430, 365, 440), label: "Copy trading", accent: R(116, 518, 60, 20), accentAt: 9 }]} />

      <ChapterTag text={TAG} ground="deep" t={f - S.rule} />
    </>
  );
};

/**
 * 2112–2184 · Hero 4. Rule (the designer's own words), the backtest it
 * produced (labelled a simulation), and the ticket's take-profit and
 * stop-loss, one per beat; a lime line is drawn on the ground from each to
 * the next, never across a capture.
 */
const Trace: React.FC<{ f: number }> = ({ f }) => {
  const H = S.hero;
  const panes: { take: Take; r: Region; label: string; at: number }[] = [
    { take: WEB.designRisk, r: R(110, 615, 352, 195), label: "The rule", at: H },
    { take: WEB.designResult, r: R(110, 196, 352, 420), label: "Backtest · a simulation", at: H + 24 },
    { take: WEB.ticket, r: R(736, 420, 456, 270), label: "Risk control · TP/SL", at: H + 48 },
  ];
  const s = 1.39;
  const gap = 70;
  const total = panes.reduce((a, p) => a + p.r.w * s, 0) + gap * 2;
  let x = (1920 - total) / 2;
  const mid = 590;
  const boxes: Box[] = panes.map((p) => {
    const b = { x, y: mid - (p.r.h * s) / 2, w: p.r.w * s, h: p.r.h * s };
    x += p.r.w * s + gap;
    return b;
  });
  const seg = (a: Box, b: Box, t: number, key: number) => {
    const x0 = a.x + a.w + 10, x1 = b.x - 10;
    const len = x1 - x0;
    return (
      <g key={key}>
        <line x1={x0} y1={mid} x2={x0 + len * t} y2={mid} stroke={C.lime} strokeWidth={4} strokeLinecap="round" />
        {t > 0.98 && <circle cx={x1} cy={mid} r={6} fill={C.lime} />}
        <circle cx={x0} cy={mid} r={6} fill={C.lime} opacity={t > 0 ? 1 : 0} />
      </g>
    );
  };
  return (
    <>
      <GroundFill ground="deep" />
      {panes.map((p, i) => {
        if (f < p.at) return null;
        const t = prog(f, p.at - 2, p.at + 7, "land");
        const b = boxes[i];
        const cam = { x: p.r.x + p.r.w / 2, y: p.r.y + p.r.h / 2, s: s * mix(1.0, 1.015, prog(f, p.at, S.automation, "lin")) };
        const local = { x: 0, y: 0, w: b.w, h: b.h };
        return (
          <div key={i} style={{ position: "absolute", left: b.x, top: b.y, width: b.w, height: b.h, opacity: t, transform: `translateY(${(1 - t) * 26}px)` }}>
            <Shot source={p.take} cam={webCam(p.take, cam)} box={local} radius={14} border shadow={0.85} />
            <PaneLabel text={p.label} ground="deep" t={f - p.at} x={2} y={-40} />
          </div>
        );
      })}
      <svg width={1920} height={1080} style={{ position: "absolute", left: 0, top: 0 }}>
        {seg(boxes[0], boxes[1], prog(f, H + 14, H + 26, "io"), 1)}
        {seg(boxes[1], boxes[2], prog(f, H + 38, H + 50, "io"), 2)}
      </svg>
    </>
  );
};
