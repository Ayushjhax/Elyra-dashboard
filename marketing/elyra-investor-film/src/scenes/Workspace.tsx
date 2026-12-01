import React from "react";
import { Sequence } from "remotion";
import cues from "../cues.json";
import { Accent, ACCOUNT_CHIP, ChapterTag, Full, GroundFill, PaneLabel, Split, type Box } from "../components/Layout";
import { Redact, Shot, type Region } from "../components/Shot";
import { clampCam, webCam } from "../lib/cam";
import { camAt, k, mix, prog } from "../lib/motion";
import { R, REG, WEB } from "../shots";

/* ---------------------------------------------------------------------------
   288–768 · Workspace and Ask Elyra (forest ground).

     288  a saved layout: "Research desk" chosen from Workspace settings
     336  the chart: timeframes, pivots, indicators, Alerts, Trade
     384  watchlist · 408 live signals · 426 decision brief and its Set alert
     444  "Brief me on SOL": the team works, the reply streams (waiting cut)
     528  punch in on its first statement
     576  Hero 1: into the reply's "Pyth" source chip; cut at 600 on the same
          geometry to "Pyth" under the chart, the panel it came from; both
          then read side by side
     648  voice: a voice conversation, listening
     696  attachments: a chart image staged in the composer, not sent
--------------------------------------------------------------------------- */

const A = cues.ask;
const END = cues.research.report;
const TAG = "Workspace & Ask Elyra";
const ASK_CLIP_FROM = A.send - 30;

/** "Pyth" in the chart's footer ("● Pyth · updated 7s ago · ±0.0284 confidence · 21 publishers") */
const FOOTER_PYTH: Region = R(362, 902, 30, 17);

export const Workspace: React.FC<{ f: number }> = ({ f }) => {
  if (f < A.layout || f >= END) return null;
  return (
    <>
      <GroundFill ground="forest" />

      {/* 288 · a saved layout: the menu, then "Research desk" (source 190 → 310 at 2.5×) */}
      <Full f={f} from={A.layout} to={A.chart} take={WEB.layouts1x} startFrom={190} rate={2.5} keys={[k(A.layout, 960, 540, 1.0), k(A.chart, 900, 560, 1.06, "lin")]} />

      {/* 336 · the chart, from the whole terminal into its controls */}
      <Full
        f={f}
        from={A.chart}
        to={A.watchlist}
        take={WEB.workspace}
        keys={[k(A.chart, 960, 540, 1.0), k(A.chart + 30, 860, 330, 1.62, "land"), k(A.watchlist, 850, 334, 1.68, "lin")]}
      >
        {(cam, b) => <Accent cam={cam} box={b} region={R(878, 256, 66, 24)} t={prog(f, A.chart + 26, A.chart + 34, "land")} pad={5} />}
      </Full>

      {/* 384 · watchlist, live signals, the decision brief with its alert entry */}
      <Split
        f={f}
        from={A.watchlist}
        to={A.send}
        ground="forest"
        kind="row"
        area={{ x: 96, y: 170, w: 1728, h: 830 }}
        gap={36}
        panes={[
          { take: WEB.workspace, region: REG.watchlist, label: "Watchlist", enterAt: 0 },
          { take: WEB.workspace, region: REG.liveSignals, label: "Live signals", enterAt: A.signals - A.watchlist },
          { take: WEB.workspace, region: REG.decisionBrief, label: "Decision brief · alert entry", enterAt: A.signals - A.watchlist + 14, accent: REG.setAlert, accentAt: 8 },
        ]}
      />

      {/* 444 · the brief: the Elyra panel's burst laid over its own page, pixel for pixel */}
      {f >= A.send && f < A.punch && <AskStream f={f} />}

      {/* 528 · its first statement, read */}
      <Full f={f} from={A.punch} to={A.heroPush} take={WEB.askAnswer} keys={[k(A.punch, 1665, 470, 2.7), k(A.punch + 12, 1665, 459, 3.45, "land"), k(A.heroPush, 1665, 459, 3.55, "lin")]} />

      {/* 576 · Hero 1 */}
      {f >= A.heroPush && f < A.voice && <SourceMatch f={f} />}

      {/* 648 · voice */}
      <Split
        f={f}
        from={A.voice}
        to={A.attach}
        ground="forest"
        kind="stack"
        area={{ x: 260, y: 160, w: 1400, h: 840 }}
        gap={56}
        panes={[
          { take: WEB.voice, region: R(1436, 166, 470, 290), label: "Voice conversation" },
          { take: WEB.voice, region: R(1436, 1014, 470, 46), label: "Orders are read back, then wait for you", enterAt: 8 },
        ]}
      />

      {/* 696 · attachments */}
      <Split
        f={f}
        from={A.attach}
        to={END}
        ground="forest"
        kind="one"
        area={{ x: 210, y: 300, w: 1500, h: 560 }}
        panes={[{ take: WEB.attach, region: R(1428, 916, 470, 152), label: "Attachments · staged, not sent", accent: R(1450, 934, 186, 38), accentAt: 10, push: 1.05 }]}
      />

      <ChapterTag text={TAG} ground="forest" t={f - A.layout} />
    </>
  );
};

/** 444–528: the Ask burst over the still it was shot from, the camera easing in on the reply. */
const AskStream: React.FC<{ f: number }> = ({ f }) => {
  const W = { w: 1920, h: 1080 };
  const keys = [k(A.send, 1500, 560, 1.18), k(A.firstWords, 1560, 600, 1.42, "io"), k(A.punch, 1600, 640, 1.6, "io")];
  const cam = clampCam(camAt(keys, f), W);
  const box = { x: 0, y: 0, ...W };
  return (
    <Shot source={WEB.askBefore} cam={webCam(WEB.askBefore, cam)} box={box}>
      <Sequence from={ASK_CLIP_FROM} layout="none">
        <Shot source={WEB.askFilm} cam={webCam(WEB.askFilm, cam)} box={box} transparent />
      </Sequence>
      <Redact cam={cam} box={box} regions={[ACCOUNT_CHIP]} />
    </Shot>
  );
};

/**
 * 576–648 · Hero 1. The camera travels from the statement to the reply's
 * sources line and into its "Pyth" chip; at 600 it cuts, on the same
 * geometry, to the word "Pyth" in the chart's own footer, then pulls back
 * until the footer and the price it describes read, while the reply's
 * statement and sources settle beside it. The chip's lime box carries
 * across the cut.
 */
const SourceMatch: React.FC<{ f: number }> = ({ f }) => {
  const W = { w: 1920, h: 1080 };
  const chip = { x: REG.askPyth.x + REG.askPyth.w / 2, y: REG.askPyth.y + REG.askPyth.h / 2 };
  const foot = { x: FOOTER_PYTH.x + FOOTER_PYTH.w / 2, y: FOOTER_PYTH.y + FOOTER_PYTH.h / 2 };
  const SZ = 7.2; // both words at the same size at the cut
  if (f < A.hero) {
    const keys = [k(A.heroPush, 1665, 459, 3.55), k(A.heroPush + 12, 1600, 924, 3.9, "io"), k(A.hero, chip.x, chip.y, SZ, "in")];
    const cam = camAt(keys, f);
    const box = { x: 0, y: 0, ...W };
    return (
      <Shot source={WEB.askAnswer} cam={webCam(WEB.askAnswer, cam)} box={box}>
        <Accent cam={cam} box={box} region={REG.askPyth} t={prog(f, A.heroPush + 6, A.heroPush + 12, "land")} pad={5} />
      </Shot>
    );
  }
  // after the cut: the chart pane shrinks from full frame to the left of a split
  const t = prog(f, A.hero, A.hero + 30, "land");
  const leftRegion = R(336, 690, 760, 236); // the chart's last candles, its scale and the footer
  const leftBoxEnd: Box = { x: 96, y: 300, w: 1040, h: 1040 * (236 / 760) };
  const leftBox: Box = {
    x: mix(0, leftBoxEnd.x, t),
    y: mix(0, leftBoxEnd.y, t),
    w: mix(1920, leftBoxEnd.w, t),
    h: mix(1080, leftBoxEnd.h, t),
  };
  const zEnd = leftBoxEnd.w / leftRegion.w;
  const camStart = { x: foot.x, y: foot.y, s: SZ };
  const camEnd = { x: leftRegion.x + leftRegion.w / 2, y: leftRegion.y + leftRegion.h / 2, s: zEnd };
  const cam = {
    x: mix(camStart.x, camEnd.x, t),
    y: mix(camStart.y, camEnd.y, t),
    s: Math.exp(mix(Math.log(camStart.s), Math.log(camEnd.s), t)),
  };
  const local = { x: 0, y: 0, w: leftBox.w, h: leftBox.h };
  const rightIn = prog(f, A.hero + 12, A.hero + 22, "land");
  const stack = [REG.askStatement, R(1448, 890, 434, 48)]; // the statement; "No SOL position is currently held." and the sources
  const zr = 1.62;
  let y = 250;
  return (
    <>
      <GroundFill ground="forest" />
      <div style={{ position: "absolute", left: leftBox.x, top: leftBox.y, width: leftBox.w, height: leftBox.h }}>
        <Shot source={WEB.askAnswer} cam={webCam(WEB.askAnswer, cam)} box={local} radius={14 * t} border={t > 0.5}>
          <Accent cam={cam} box={local} region={FOOTER_PYTH} t={1} pad={5} />
        </Shot>
        {t > 0.6 && <PaneLabel text="The chart's own source line" ground="forest" t={(t - 0.6) * 30} x={2} y={-40} />}
      </div>
      {rightIn > 0 &&
        stack.map((r, i) => {
          const b = { x: 1180, y, w: r.w * zr, h: r.h * zr };
          const cam2 = { x: r.x + r.w / 2, y: r.y + r.h / 2, s: zr };
          y += r.h * zr + 70;
          const lb = { x: 0, y: 0, w: b.w, h: b.h };
          return (
            <div key={i} style={{ position: "absolute", left: b.x, top: b.y, width: b.w, height: b.h, opacity: rightIn, transform: `translateX(${(1 - rightIn) * 60}px)` }}>
              <Shot source={WEB.askAnswer} cam={webCam(WEB.askAnswer, cam2)} box={lb} radius={14} border>
                {i === 1 && <Accent cam={cam2} box={lb} region={REG.askPyth} t={1} pad={4} />}
              </Shot>
              <PaneLabel text={i === 0 ? "Ask Elyra · the reply" : "Its sources, and your account"} ground="forest" t={(f - A.hero - 12) - i * 4} x={2} y={-40} />
            </div>
          );
        })}
    </>
  );
};
