import React from "react";
import { Sequence } from "remotion";
import cues from "../cues.json";
import { Mark, Shot } from "../components/Shot";
import { clampCam, webCam } from "../lib/cam";
import { camAt, k, prog, type Cam, type CamKey } from "../lib/motion";
import { ASK_GEO, TAKE, WEB, type Take } from "../shots";
import { type Layout } from "../theme";

/* ---------------------------------------------------------------------------
   200–700 · Ask what moved SOL. Then check the sources.

   200–275  The desktop revealed: the camera pulls back from the composer to
            the chart and Ask Elyra side by side while the question is typed
            (the 2x sequence of the panel, one key a frame, laid over the 2x
            still of the same widened workspace, played at ~2x).
   275      Sent: the take's own Enter.
   275–450  The team at work and the answer streaming: the 2x burst of the
            panel (shot through the whole run) laid over the same workspace
            still; the waiting is cut out: the send, the team at work, the
            first words, the last lines landing on their sources.
   450–600  The line that names a level, and its sources line, enlarged from
            the 2x still of the finished answer and held 2.5 s.
   600–700  That level where the desktop shows it: the decision brief's
            nearest level, "Pivot at $71.1333", inside the answer's
            $71.1–71.2 cluster, and the price the phone's alert will use.
--------------------------------------------------------------------------- */

const FPS = 60;
const TYPE_RATE = (TAKE.typing.lead + TAKE.typing.chars) / (cues.typeTo - cues.reveal);

/** One retimed piece of the stream: film frames [a, b) show take seconds from `t` at `rate`. */
type Seg = { a: number; b: number; t: number; rate: number };
const SEGS: Seg[] = [
  { a: cues.send - 6, b: cues.send + 34, t: TAKE.ask.send - 6 / FPS, rate: 1 }, // the send; "Elyra is working…"
  { a: cues.send + 34, b: cues.firstWords, t: TAKE.ask.team, rate: 1.6 }, // the team at work: Research reading the market
  { a: cues.firstWords, b: cues.firstWords + 44, t: TAKE.ask.firstText, rate: 1.25 }, // the first words
  { a: cues.firstWords + 44, b: cues.lineFocus, t: TAKE.ask.done - ((cues.lineFocus - cues.firstWords - 44) / FPS) * 2.6, rate: 2.6 }, // the last lines, into the sources
];

function Piece({ take, box, cam, seg, offset = 0, transparent = false }: { take: Take; box: { x: number; y: number; w: number; h: number }; cam: Cam; seg: Seg; offset?: number; transparent?: boolean }) {
  return (
    <Sequence from={seg.a} durationInFrames={seg.b - seg.a} layout="none">
      <Shot source={take} cam={webCam(take, cam)} box={box} startFrom={Math.max(0, (seg.t - offset) * FPS)} rate={seg.rate} transparent={transparent} />
    </Sequence>
  );
}

export const Ask: React.FC<{ L: Layout; f: number }> = ({ L, f }) => {
  if (f < cues.reveal || f >= cues.backtest) return null;
  const wide = L.id === "wide";
  const full = { x: 0, y: 0, w: L.W, h: L.H };
  const line = ASK_GEO.line, src = ASK_GEO.sources, lvl = ASK_GEO.level;

  // 200–450: one continuous camera over the typing and the stream
  const liveKeys: CamKey[] = wide
    ? [k(cues.reveal, 1560, 880, 2.2), k(cues.typeTo - 4, 1112, 600, 1.2, "land"), k(cues.send + 30, 1180, 604, 1.28, "io"), k(cues.answerDone, 1660, 640, 1.78, "io")]
    : [k(cues.reveal, 1660, 900, 2.3), k(cues.typeTo - 4, 1660, 620, 2.08, "land"), k(cues.answerDone, 1660, 660, 2.18, "io")];
  const liveCam = clampCam(camAt(liveKeys, f), full);

  // 450–600: the line, then line and sources together
  const both = { x: line.x, y: line.y, w: Math.max(line.w, src.w), h: src.y + src.h - line.y };
  const zLine = wide ? 3.2 : 2.45;
  const zBoth = wide ? 3.0 : 2.4;
  const readKeys: CamKey[] = [
    k(cues.lineFocus, 1660, 640, 1.78),
    k(cues.lineFocus + 20, line.x + line.w / 2, line.y + line.h / 2 + 30, zLine, "land"),
    k(cues.sourceFocus + 14, both.x + both.w / 2, both.y + both.h / 2, zBoth, "land"),
    k(cues.levelFocus, both.x + both.w / 2, both.y + both.h / 2 + 4, zBoth * 1.02, "lin"),
  ];
  const readCam = clampCam(camAt(readKeys, f), full);

  // 600–700: the level in the decision brief
  const levelKeys: CamKey[] = [k(cues.levelFocus, lvl.x + lvl.w / 2, lvl.y + lvl.h / 2 + 30, wide ? 2.7 : 2.45), k(cues.backtest, lvl.x + lvl.w / 2, lvl.y + lvl.h / 2 + 26, wide ? 2.85 : 2.55, "lin")];
  const levelCam = clampCam(camAt(levelKeys, f), full);

  return (
    <>
      {f < cues.send - 6 && (
        <>
          <Shot source={WEB.askWorkspace} cam={webCam(WEB.askWorkspace, liveCam)} box={full} />
          <Sequence from={cues.reveal} durationInFrames={cues.send - 6 - cues.reveal} layout="none">
            <Shot source={WEB.typing} cam={webCam(WEB.typing, liveCam)} box={full} startFrom={0} rate={TYPE_RATE} transparent />
          </Sequence>
        </>
      )}
      {f >= cues.send - 6 && f < cues.lineFocus &&
        SEGS.filter((s) => f >= s.a && f < s.b).map((seg, i) => (
          <React.Fragment key={i}>
            <Shot source={WEB.askWorkspace} cam={webCam(WEB.askWorkspace, liveCam)} box={full} />
            <Piece take={WEB.answer2x} box={full} cam={liveCam} seg={seg} transparent />
          </React.Fragment>
        ))}
      {f >= cues.lineFocus && f < cues.levelFocus && (
        <Shot source={WEB.answer} cam={webCam(WEB.answer, readCam)} box={full}>
          <Mark cam={readCam} box={full} region={line} t={prog(f, cues.lineFocus + 14, cues.lineFocus + 32, "land")} />
          <Mark cam={readCam} box={full} region={src} t={prog(f, cues.sourceFocus, cues.sourceFocus + 16, "land")} pad={8} />
        </Shot>
      )}
      {f >= cues.levelFocus && (
        <Shot source={WEB.workspace} cam={webCam(WEB.workspace, levelCam)} box={full}>
          <Mark cam={levelCam} box={full} region={lvl} t={prog(f, cues.levelFocus + 8, cues.levelFocus + 26, "land")} />
        </Shot>
      )}
    </>
  );
};
