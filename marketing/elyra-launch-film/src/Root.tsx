import React from "react";
import { Composition, Still } from "remotion";
import { Film } from "./Film";
import { Thumbnail } from "./Thumbnail";
import { FPS, FRAMES, TALL, WIDE } from "./theme";

/* Two purpose-composed cuts of one film, both 3,300 frames at 60 fps:
     LaunchFilm          1920 × 1080, the master
     LaunchFilmVertical  1080 × 1920, the social edit
   `card` is "live": the dApp Store listing was confirmed on the Seeker on
   1 December 2026 (output/elyra-launch-film/captures/phone). */
export const Root: React.FC = () => (
  <>
    <Composition
      id="LaunchFilm"
      component={Film}
      durationInFrames={FRAMES}
      fps={FPS}
      width={WIDE.W}
      height={WIDE.H}
      defaultProps={{ layout: "wide", card: "live", withAudio: true }}
    />
    <Composition
      id="LaunchFilmVertical"
      component={Film}
      durationInFrames={FRAMES}
      fps={FPS}
      width={TALL.W}
      height={TALL.H}
      defaultProps={{ layout: "tall", card: "live", withAudio: true }}
    />
    <Still id="Thumbnail" component={Thumbnail} width={WIDE.W} height={WIDE.H} defaultProps={{ layout: "wide" as const }} />
    <Still id="ThumbnailVertical" component={Thumbnail} width={TALL.W} height={TALL.H} defaultProps={{ layout: "tall" as const }} />
  </>
);
