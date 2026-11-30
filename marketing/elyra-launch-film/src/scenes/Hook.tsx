import React from "react";
import { Sequence } from "remotion";
import cues from "../cues.json";
import { Shot } from "../components/Shot";
import { Title } from "../components/Type";
import { clampCam, webCam } from "../lib/cam";
import { camAt, k, type CamKey } from "../lib/motion";
import { GEO, WEB } from "../shots";
import { C, type Layout } from "../theme";

/* ---------------------------------------------------------------------------
   0–200 · The hook.

   0–100   Inside the live SOL chart. The site guards the embedded chart until
           it is clicked, so the take opens on that one dry click (frame
           `hookClick`), then the crosshair travels once across the recent
           swing and settles on the latest bar. The 2x frame-by-frame sequence
           plays at 1.25 so the move lands before the cut.
   100–200 Ask Elyra's composer, waiting, its caret blinking: the 2x burst of
           the focused composer laid exactly over the 2x still of the same
           workspace.

   "What would change your mind?" is on screen from the opening beat, top
   left over the forest, and leaves as the desktop is revealed on 200.
--------------------------------------------------------------------------- */

const RATE = 1.25;
/** The sequence frame at film frame 0: its click lands on `hookClick`. */
const START = GEO.crosshair.CLICK - cues.hookClick * RATE;

export const Hook: React.FC<{ L: Layout; f: number }> = ({ L, f }) => {
  if (f >= cues.reveal) return null;
  const wide = L.id === "wide";
  const full = { x: 0, y: 0, w: L.W, h: L.H };
  const win = wide ? full : { x: 0, y: 420, w: L.W, h: 1180 };

  const chartKeys: CamKey[] = wide
    ? [k(0, 1100, 600, 2.6), k(cues.hookCut, 1150, 612, 2.76, "lin")]
    : [k(0, 1250, 600, 2.5), k(cues.hookCut, 1300, 610, 2.64, "lin")];
  const composerKeys: CamKey[] = wide
    ? [k(cues.hookCut, 1536, 864, 2.5), k(cues.reveal, 1530, 860, 2.62, "lin")]
    : [k(cues.hookCut, 1700, 840, 2.3), k(cues.reveal, 1700, 836, 2.42, "lin")];

  const chartCam = clampCam(camAt(chartKeys, f), win);
  const composerCam = clampCam(camAt(composerKeys, f), win);

  return (
    <>
      {f < cues.hookCut && (
        <Sequence from={0} durationInFrames={cues.hookCut} layout="none">
          <Shot source={WEB.crosshair} cam={webCam(WEB.crosshair, chartCam)} box={win} startFrom={START} rate={RATE} />
        </Sequence>
      )}
      {f >= cues.hookCut && (
        <>
          <Shot source={WEB.workspace} cam={webCam(WEB.workspace, composerCam)} box={win} />
          <Sequence from={cues.hookCut} durationInFrames={cues.reveal - cues.hookCut} layout="none">
            <Shot source={WEB.composerWait} cam={webCam(WEB.composerWait, composerCam)} box={win} transparent startFrom={6} />
          </Sequence>
        </>
      )}
      {/* film light under the title, never UI: the forest deepening toward the top of the frame */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: wide
            ? `linear-gradient(180deg, ${C.base} 0%, rgba(16,23,16,0.82) 16%, rgba(16,23,16,0) 40%)`
            : `linear-gradient(180deg, ${C.base} 0%, ${C.base} 18%, rgba(16,23,16,0) 24%, rgba(16,23,16,0) 82%, ${C.base} 88%)`,
        }}
      />
      <Title
        text="What would change your mind?"
        f={f}
        inAt={0}
        outAt={cues.reveal - 16}
        x={wide ? 116 : 84}
        y={wide ? 84 : 150}
        size={wide ? 100 : 104}
        maxWidth={wide ? undefined : 900}
        stagger={4}
      />
    </>
  );
};
