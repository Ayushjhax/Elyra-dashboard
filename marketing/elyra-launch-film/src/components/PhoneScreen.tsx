import React from "react";
import { OffthreadVideo, Sequence, staticFile } from "remotion";
import type { Take } from "../shots";
import { C, F } from "../theme";

/* The Seeker's app area (1200 × 2520 device px) playing one native take.
   `at` is the film frame on which source frame `startFrom` shows; `rate`
   retimes it. A take not shot yet is a slate in the same place. */
export const PhoneScreen: React.FC<{ take: Take; at: number; startFrom?: number; rate?: number; until?: number; scrollY?: number }> = ({ take, at, startFrom = 0, rate = 1, until = 3300, scrollY = 0 }) => {
  if (take.missing) {
    return (
      <div
        data-slate
        style={{
          position: "absolute",
          inset: 0,
          background: `repeating-linear-gradient(135deg, ${C.panel} 0 40px, ${C.raised} 40px 80px)`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 90,
          boxSizing: "border-box",
          fontFamily: F.sans,
          fontWeight: 500,
          fontSize: 64,
          color: C.stone,
          textAlign: "center",
          lineHeight: 1.3,
        }}
      >
        <div>
          <div style={{ color: C.lime, letterSpacing: "0.1em", fontSize: 46, marginBottom: 24 }}>TAKE PENDING</div>
          {take.note}
        </div>
      </div>
    );
  }
  return (
    <Sequence from={at} durationInFrames={Math.max(1, until - at)} layout="none">
      <div style={{ position: "absolute", left: 0, top: -scrollY, width: 1200, height: 2520 }}>
        <OffthreadVideo src={staticFile(take.src)} startFrom={Math.round(startFrom)} playbackRate={rate} muted style={{ width: 1200, height: 2520 }} />
      </div>
    </Sequence>
  );
};
