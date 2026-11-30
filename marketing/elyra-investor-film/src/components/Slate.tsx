import React from "react";
import { C, F } from "../theme";
import type { Region } from "./Shot";

/* A stand-in for a take not shot yet: it holds the shot's place and time in
   the cut and says what belongs there. It never ships in a delivered master
   (scripts/qc.sh fails a render that still contains one). */
export const Slate: React.FC<{ box: Region; note: string; radius?: number }> = ({ box, note, radius = 18 }) => (
  <div
    data-slate
    style={{
      position: "absolute",
      left: box.x,
      top: box.y,
      width: box.w,
      height: box.h,
      borderRadius: radius,
      background: `repeating-linear-gradient(135deg, ${C.panel} 0 22px, ${C.raised} 22px 44px)`,
      border: `2px dashed ${C.borderAccent}`,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: 40,
      boxSizing: "border-box",
    }}
  >
    <div style={{ fontFamily: F.sans, fontWeight: 500, fontSize: Math.max(18, Math.min(34, box.w / 26)), color: C.stone, textAlign: "center", lineHeight: 1.3 }}>
      <div style={{ color: C.lime, letterSpacing: "0.1em", fontSize: "0.72em", marginBottom: 10 }}>TAKE PENDING</div>
      {note}
    </div>
  </div>
);
