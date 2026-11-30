import React, { useEffect, useState } from "react";
import { AbsoluteFill, Audio, continueRender, delayRender, staticFile, useCurrentFrame } from "remotion";
import { loadFonts } from "./fonts";
import { Alert } from "./scenes/Alert";
import { Ask } from "./scenes/Ask";
import { End, type Card } from "./scenes/End";
import { Hero } from "./scenes/Hero";
import { Hook } from "./scenes/Hook";
import { Paper } from "./scenes/Paper";
import { Together } from "./scenes/Together";
import { Widen } from "./scenes/Widen";
import { C, TALL, WIDE } from "./theme";

/* ---------------------------------------------------------------------------
   "What would change your mind?": 55 s, 3,300 frames at 60 fps, 144 BPM
   (one bar = 100 frames). One real SOL question, from the desktop terminal to
   a price alert on the Seeker.

     0–200      Hook: inside the live SOL chart; Ask Elyra waiting
     200–700    Ask: the question, the streamed answer, one line and its source
     700–1200   Paper: a real backtest, then the paper ticket
     1200–1650  Portfolio, Scout, the Desk
     1650–2200  The handoff: desktop chart → Seeker
     2200–2700  The price alert on the phone, two inserts
     2700–3000  Both screens: "Make your own call."
     3000–3300  End card

   Every scene reads the composition's frame and its sync points from
   src/cues.json, which the score (audio/score.mjs) reads too. Scenes are
   mounted at the top level (not inside offset Sequences) so every frame
   number in them is a film frame.
--------------------------------------------------------------------------- */

export type FilmProps = { layout: "wide" | "tall"; card: Card; withAudio: boolean };

export const Film: React.FC<FilmProps> = ({ layout, card, withAudio }) => {
  const [handle] = useState(() => delayRender("fonts"));
  useEffect(() => {
    loadFonts().then(() => continueRender(handle));
  }, [handle]);
  const f = useCurrentFrame();
  const L = layout === "wide" ? WIDE : TALL;
  return (
    <AbsoluteFill style={{ background: C.base, overflow: "hidden" }}>
      <Hook L={L} f={f} />
      <Ask L={L} f={f} />
      <Paper L={L} f={f} />
      <Widen L={L} f={f} />
      <Hero L={L} f={f} />
      <Alert L={L} f={f} />
      <Together L={L} f={f} />
      <End L={L} f={f} card={card} />
      {withAudio && <Audio src={staticFile(card === "live" ? "audio/launch-mix-live.wav" : "audio/launch-mix-prerelease.wav")} />}
    </AbsoluteFill>
  );
};
