import React, { useEffect, useState } from "react";
import { AbsoluteFill, Audio, continueRender, delayRender, staticFile, useCurrentFrame } from "remotion";
import { loadFonts } from "./fonts";
import { Agents } from "./scenes/Agents";
import { Capital } from "./scenes/Capital";
import { Close } from "./scenes/Close";
import { ColdOpen } from "./scenes/ColdOpen";
import { Mobile } from "./scenes/Mobile";
import { Reach } from "./scenes/Reach";
import { Research } from "./scenes/Research";
import { Strategy } from "./scenes/Strategy";
import { Workspace } from "./scenes/Workspace";
import { C } from "./theme";

/* ---------------------------------------------------------------------------
   Elyra investor film: 72 s, 4,320 frames at 60 fps, 150 BPM (a beat is 24
   frames, a bar 96). The web platform first, family by family; the native
   app on a Solana Seeker at 0:56; the close on the dApp Store listing.

     0–288       Cold open: four products, four actions; the title
     288–768     Workspace and Ask Elyra            (Hero 1 at 576)
     768–1344    Research and markets               (Hero 2 at 1056)
     1344–1728   Capital and wallets                (Hero 3 at 1632)
     1728–2304   Strategy and trading               (Hero 4 at 2112)
     2304–2880   AI funds and agent rails           (Hero 5 at 2688)
     2880–3360   Forecasts, competition and reach   (the impact at 3240)
     3360–4032   The Seeker
     4032–4320   The close

   Every scene reads the film frame and its sync points from src/cues.json,
   which the score (audio/score.mjs) reads too; scenes are mounted at the top
   level so every frame number in them is a film frame.
--------------------------------------------------------------------------- */

export type FilmProps = { withAudio: boolean };

export const Film: React.FC<FilmProps> = ({ withAudio }) => {
  const [handle] = useState(() => delayRender("fonts"));
  useEffect(() => {
    loadFonts().then(() => continueRender(handle));
  }, [handle]);
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: C.base, overflow: "hidden" }}>
      <ColdOpen f={f} />
      <Workspace f={f} />
      <Research f={f} />
      <Capital f={f} />
      <Strategy f={f} />
      <Agents f={f} />
      <Reach f={f} />
      <Mobile f={f} />
      <Close f={f} />
      {withAudio && <Audio src={staticFile("audio/investor-mix-live.wav")} />}
    </AbsoluteFill>
  );
};
