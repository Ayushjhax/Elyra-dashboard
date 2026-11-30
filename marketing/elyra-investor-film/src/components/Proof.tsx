import React from "react";
import { Sequence } from "remotion";
import { webCam } from "../lib/cam";
import { ease, mix, prog } from "../lib/motion";
import type { Take } from "../shots";
import { C, F, GROUND, type Ground } from "../theme";
import { Redact, Shot, type Region } from "./Shot";

/* ---------------------------------------------------------------------------
   The film's three recurring compositions.

   Full   a full-width desktop capture, with a camera (CSS px and zoom).
   Proof  one region of a capture pulled out as a large rectangle, uniformly
          scaled to fit its box (never stretched), on the chapter's ground.
   Split  several proofs in one row or grid, their edges aligned exactly.

   Labels sit outside the captures (above a proof, on the ground), and a lime
   accent marks a real control for a moment; neither covers a value.
--------------------------------------------------------------------------- */

export type Pane = {
  take: Take;
  /** the region of the page shown (CSS px) */
  region: Region;
  /** a product name shown above the pane, on the ground */
  label?: string;
  /** a real control or value to mark briefly in lime (CSS px) */
  accent?: Region;
  /** regions to blur (account identifiers) */
  redact?: Region[];
  /** video takes: source frame at the pane's first film frame, and rate */
  startFrom?: number;
  rate?: number;
  /** slow push over the pane's life: zoom multiplier at its end */
  push?: number;
};

/** The zoom that fits a CSS region into a box, and the camera centred on it. */
function fitCam(region: Region, box: { w: number; h: number }) {
  const z = Math.min(box.w / region.w, box.h / region.h);
  return { x: region.x + region.w / 2, y: region.y + region.h / 2, s: z };
}

export const Ground_: React.FC<{ ground: Ground }> = ({ ground }) => (
  <div style={{ position: "absolute", inset: 0, background: GROUND[ground].bg }} />
);

/** One proof pane inside an output box. `t` is the shot's local frame. */
export const ProofPane: React.FC<{
  pane: Pane;
  box: Region;
  t: number;
  dur: number;
  ground: Ground;
  enterAt?: number;
  from?: number;
  radius?: number;
  labelSize?: number;
}> = ({ pane, box, t, dur, ground, enterAt = 0, from = 0, radius = 14, labelSize = 22 }) => {
  const g = GROUND[ground];
  const a = prog(t, enterAt, enterAt + 7, "land");
  if (t < enterAt) return null;
  const base = fitCam(pane.region, box);
  const push = pane.push ?? 1.035;
  const cam = { ...base, s: base.s * mix(1, push, prog(t, enterAt, dur, "lin")) };
  const accentT = pane.accent ? prog(t, enterAt + 8, enterAt + 16, "land") * (1 - prog(t, dur - 10, dur, "lin")) : 0;
  const shotBox = { x: 0, y: 0, w: box.w, h: box.h };
  const inner = (
    <Shot source={pane.take} cam={webCam(pane.take, cam)} box={shotBox} radius={radius} border={ground !== "ivory"} shadow={ground === "ivory" ? 0.55 : 0.9} startFrom={pane.startFrom ?? 0} rate={pane.rate ?? 1}>
      {pane.redact && <Redact cam={cam} box={shotBox} regions={pane.redact} />}
      {pane.accent && accentT > 0 && <Accent cam={cam} box={shotBox} region={pane.accent} t={accentT} />}
    </Shot>
  );
  return (
    <div style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, opacity: a, transform: `translateY(${(1 - a) * 18}px) scale(${mix(0.985, 1, a)})` }}>
      {pane.take.video ? (
        <Sequence from={from + enterAt} layout="none">
          {inner}
        </Sequence>
      ) : (
        inner
      )}
      {pane.label && (
        <div
          style={{
            position: "absolute",
            left: 2,
            top: -labelSize * 1.9,
            fontFamily: F.sans,
            fontWeight: 600,
            fontSize: labelSize,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: g.sub,
            whiteSpace: "nowrap",
          }}
        >
          {pane.label}
        </div>
      )}
    </div>
  );
};

/** A brief lime outline on a real control, drawn just outside it. */
export const Accent: React.FC<{ cam: { x: number; y: number; s: number }; box: { w: number; h: number }; region: Region; t: number }> = ({ cam, box, region, t }) => {
  const x0 = box.w / 2 + (region.x - cam.x) * cam.s - 8;
  const y0 = box.h / 2 + (region.y - cam.y) * cam.s - 8;
  const w = region.w * cam.s + 16, h = region.h * cam.s + 16;
  const grow = 0.94 + 0.06 * ease("out", t);
  return (
    <div
      style={{
        position: "absolute",
        left: x0 + (w * (1 - grow)) / 2,
        top: y0 + (h * (1 - grow)) / 2,
        width: w * grow,
        height: h * grow,
        borderRadius: 10,
        border: `2px solid ${C.lime}`,
        boxShadow: "0 0 0 1px rgba(228,235,157,0.18)",
        opacity: Math.min(1, t * 1.3),
      }}
    />
  );
};

/** Lays out N panes edge-aligned inside a frame area: a row, or a 2 × 2 grid. */
export function splitBoxes(n: number, area: Region, gap = 28, mode: "row" | "grid" = "row"): Region[] {
  if (mode === "grid" && n === 4) {
    const w = (area.w - gap) / 2, h = (area.h - gap) / 2;
    return [0, 1, 2, 3].map((i) => ({ x: area.x + (i % 2) * (w + gap), y: area.y + Math.floor(i / 2) * (h + gap), w, h }));
  }
  const w = (area.w - gap * (n - 1)) / n;
  return Array.from({ length: n }, (_, i) => ({ x: area.x + i * (w + gap), y: area.y, w, h: area.h }));
}

/** The chapter's name, kept on screen across its quick inserts. */
export const ChapterTag: React.FC<{ text: string; ground: Ground; t: number; x?: number; y?: number; size?: number }> = ({ text, ground, t, x = 72, y = 52, size = 22 }) => {
  const a = prog(t, 0, 10, "out");
  const g = GROUND[ground];
  return (
    <div style={{ position: "absolute", left: x, top: y, display: "flex", alignItems: "center", gap: 14, opacity: a, fontFamily: F.sans, fontWeight: 600, fontSize: size, letterSpacing: "0.12em", textTransform: "uppercase", color: g.ink }}>
      <span style={{ width: 22, height: 2, background: ground === "ivory" ? C.green : C.lime, display: "inline-block" }} />
      {text}
    </div>
  );
};

/** A full-frame web capture with a keyed CSS camera. */
export const FullWeb: React.FC<{ take: Take; cam: { x: number; y: number; s: number }; W: number; H: number; from: number; startFrom?: number; rate?: number; redact?: Region[]; children?: React.ReactNode }> = ({ take, cam, W, H, from, startFrom = 0, rate = 1, redact, children }) => {
  const box = { x: 0, y: 0, w: W, h: H };
  const shot = (
    <Shot source={take} cam={webCam(take, cam)} box={box} startFrom={startFrom} rate={rate}>
      {redact && <Redact cam={cam} box={box} regions={redact} />}
      {children}
    </Shot>
  );
  return take.video ? <Sequence from={from} layout="none">{shot}</Sequence> : shot;
};
