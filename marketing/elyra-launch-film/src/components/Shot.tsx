import React from "react";
import { Img, OffthreadVideo, staticFile } from "remotion";
import { C } from "../theme";
import type { Cam } from "../lib/motion";

/* ---------------------------------------------------------------------------
   A window onto one real capture. A camera says which source point sits at
   the window's centre and how many output pixels one source pixel covers.
   Sources are only ever moved and uniformly scaled, never stretched, and
   nothing in a capture is repainted.

   A video source plays from `startFrom` (source frames at 60 fps) at
   `rate`, counted from the enclosing <Sequence>'s first frame, so a take can
   be retimed (waiting cut out) without touching its pixels.
--------------------------------------------------------------------------- */

export type Src = { src: string; w: number; h: number; video?: boolean };
export type Region = { x: number; y: number; w: number; h: number };

export const centre = (r: Region) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

export const Shot: React.FC<{
  source: Src;
  cam: Cam;
  /** the window, in output pixels (default: the whole frame) */
  box: Region;
  startFrom?: number;
  rate?: number;
  radius?: number;
  border?: boolean;
  shadow?: number;
  opacity?: number;
  /** no forest behind the capture: for a part of the page laid over a whole */
  transparent?: boolean;
  children?: React.ReactNode;
}> = ({ source, cam, box, startFrom = 0, rate = 1, radius = 0, border = false, shadow = 0, opacity = 1, transparent = false, children }) => {
  const left = box.w / 2 - cam.x * cam.s;
  const top = box.h / 2 - cam.y * cam.s;
  return (
    <div
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.w,
        height: box.h,
        borderRadius: radius,
        overflow: "hidden",
        background: transparent ? undefined : C.base,
        border: border ? `1px solid ${C.border}` : undefined,
        boxShadow: shadow > 0 ? `0 ${28 * shadow}px ${64 * shadow}px rgba(0,0,0,${0.5 * shadow}), 0 ${6 * shadow}px ${16 * shadow}px rgba(0,0,0,${0.32 * shadow})` : undefined,
        opacity,
      }}
    >
      <div style={{ position: "absolute", left, top, width: source.w * cam.s, height: source.h * cam.s }}>
        {source.video ? (
          <OffthreadVideo src={staticFile(source.src)} startFrom={Math.round(startFrom)} playbackRate={rate} muted style={{ width: "100%", height: "100%" }} />
        ) : (
          <Img src={staticFile(source.src)} style={{ width: "100%", height: "100%" }} />
        )}
      </div>
      {children}
    </div>
  );
};

/** Where a source point lands inside a Shot's box, in output pixels relative to the box. */
export function project(cam: Cam, box: Region, x: number, y: number): [number, number] {
  return [box.w / 2 + (x - cam.x) * cam.s, box.h / 2 + (y - cam.y) * cam.s];
}

/**
 * A lime bracket drawn around one element of a capture, in source
 * coordinates, so it stays on the element under any camera move. Lime marks
 * what the agent produced, as in the product.
 */
export const Mark: React.FC<{ cam: Cam; box: Region; region: Region; t: number; pad?: number; fill?: boolean }> = ({ cam, box, region, t, pad = 10, fill = false }) => {
  if (t <= 0) return null;
  const [x0, y0] = project(cam, box, region.x, region.y);
  const [x1, y1] = project(cam, box, region.x + region.w, region.y + region.h);
  const w = x1 - x0 + pad * 2, h = y1 - y0 + pad * 2;
  const grow = 0.94 + 0.06 * t;
  return (
    <div
      style={{
        position: "absolute",
        left: x0 - pad + (w * (1 - grow)) / 2,
        top: y0 - pad + (h * (1 - grow)) / 2,
        width: w * grow,
        height: h * grow,
        borderRadius: 10,
        border: `2px solid ${C.lime}`,
        background: fill ? "rgba(228,235,157,0.07)" : undefined,
        opacity: Math.min(1, t * 1.4),
        boxShadow: "0 0 0 1px rgba(228,235,157,0.18)",
      }}
    />
  );
};

/**
 * A privacy blur over regions of a capture (CSS px, with the CSS camera the
 * scene framed it with): the header's account chip carries a truncated
 * wallet address. It is the only change ever made to a capture's pixels.
 */
export const Redact: React.FC<{ cam: Cam; box: Region; regions: Region[] }> = ({ cam, box, regions }) => (
  <>
    {regions.map((r, i) => {
      const [x0, y0] = project(cam, box, r.x, r.y);
      const [x1, y1] = project(cam, box, r.x + r.w, r.y + r.h);
      if (x1 < 0 || y1 < 0 || x0 > box.w || y0 > box.h) return null;
      return (
        <div
          key={i}
          style={{
            position: "absolute",
            left: x0,
            top: y0,
            width: x1 - x0,
            height: y1 - y0,
            borderRadius: 8 * cam.s,
            backdropFilter: `blur(${Math.max(6, 7 * cam.s)}px)`,
            WebkitBackdropFilter: `blur(${Math.max(6, 7 * cam.s)}px)`,
            background: "rgba(24,33,23,0.55)",
          }}
        />
      );
    })}
  </>
);
