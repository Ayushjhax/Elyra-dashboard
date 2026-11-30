import React from "react";
import { useCurrentFrame } from "remotion";
import { C } from "../theme";
import { hash } from "../lib/motion";

/* ---------------------------------------------------------------------------
   The stage behind the screens: the product's dark forest with one soft pool
   of moss light and a fine grain. A surface, not wallpaper: it never moves on
   its own except for the grain.
--------------------------------------------------------------------------- */

export const Backdrop: React.FC<{ W: number; H: number; glowX?: number; glowY?: number; glow?: number }> = ({ W, H, glowX = W / 2, glowY = H / 2, glow = 1 }) => {
  const f = useCurrentFrame();
  const gx = Math.floor(hash(Math.floor(f / 2)) * 200);
  const gy = Math.floor(hash(Math.floor(f / 2) + 7) * 200);
  const r = Math.max(W, H);
  return (
    <div style={{ position: "absolute", inset: 0, background: C.base, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: glow,
          background: `radial-gradient(${r * 0.58}px ${r * 0.4}px at ${glowX}px ${glowY}px, rgba(69,112,61,0.20) 0%, rgba(46,81,41,0.09) 40%, rgba(16,23,16,0) 74%)`,
        }}
      />
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(140% 120% at 50% 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.42) 100%)" }} />
      <svg style={{ position: "absolute", left: -gx, top: -gy, opacity: 0.06, mixBlendMode: "screen" }} width={W + 240} height={H + 240}>
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#grain)" />
      </svg>
    </div>
  );
};
