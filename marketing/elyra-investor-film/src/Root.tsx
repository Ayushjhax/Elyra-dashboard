import React from "react";
import { Composition, Still } from "remotion";
import { Film } from "./Film";
import { Poster } from "./Poster";
import { FPS, FRAMES, WIDE } from "./theme";

/* The investor master, 1920 × 1080 at 60 fps, 4,320 frames (72 s), and its
   review poster. The listing was confirmed live on the Seeker on 1 Dec 2026
   (captures/phone/n06-store), so the close reads "Live on Solana dApp Store". */
export const Root: React.FC = () => (
  <>
    <Composition id="InvestorFilm" component={Film} durationInFrames={FRAMES} fps={FPS} width={WIDE.W} height={WIDE.H} defaultProps={{ withAudio: true }} />
    <Still id="Poster" component={Poster} width={WIDE.W} height={WIDE.H} />
  </>
);
