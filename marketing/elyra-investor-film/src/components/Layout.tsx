import React from "react";
import { Sequence } from "remotion";
import { webCam } from "../lib/cam";
import { camAt, ease, mix, prog, type CamKey, type Ease } from "../lib/motion";
import type { Take } from "../shots";
import { C, F, GROUND, type Ground } from "../theme";
import { Redact, Shot, type Region } from "./Shot";

/* ---------------------------------------------------------------------------
   The film's three recurring compositions, as functions of the film frame.

   Full    a full-width desktop capture under a keyed CSS camera.
   Panel   one region of a capture pulled out as a large rectangle on the
           chapter's ground, uniformly scaled (never stretched).
   Split   several panels sharing one zoom, their edges aligned exactly:
           a row (tops and bottoms aligned), a stack (left edges aligned) or
           a 2 × 2 grid.

   Labels sit on the ground above a panel, never on a capture; a lime accent
   is drawn just outside a real control for a moment and never covers a
   value. The only change ever made to a capture is a privacy blur.
--------------------------------------------------------------------------- */

/** The header's account chip: a truncated wallet address, blurred in every full frame. */
export const ACCOUNT_CHIP: Region = { x: 1782, y: 20, w: 78, h: 26 };

export type PaneSpec = {
  take: Take;
  /** the part of the page shown (CSS px) */
  region: Region;
  /** the product's own name for it, shown on the ground above */
  label?: string;
  /** a real control or value to mark in lime (CSS px), from `accentAt` frames after the pane enters */
  accent?: Region;
  accentAt?: number;
  redact?: Region[];
  /** video takes: source frame at the pane's first frame, and the rate */
  startFrom?: number;
  rate?: number;
  /** slow push over the pane's life (zoom multiplier at its end) */
  push?: number;
  /** CSS px the camera drifts over the pane's life */
  drift?: { x: number; y: number };
  /** frames after the split starts that this pane enters (default: index × stagger) */
  enterAt?: number;
};

export type Box = Region;

/** The largest box with the region's aspect inside an area, centred. */
export function fitBox(region: Region, area: Box, maxS = Infinity): Box {
  const s = Math.min(maxS, area.w / region.w, area.h / region.h);
  const w = region.w * s, h = region.h * s;
  return { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h };
}

/** Panels side by side at one zoom: tops and bottoms aligned, the row centred. */
export function rowBoxes(regions: Region[], area: Box, gap = 32, maxS = 2.4): { boxes: Box[]; s: number } {
  const s = Math.min(maxS, (area.w - gap * (regions.length - 1)) / regions.reduce((a, r) => a + r.w, 0), area.h / Math.max(...regions.map((r) => r.h)));
  const total = regions.reduce((a, r) => a + r.w * s, 0) + gap * (regions.length - 1);
  let x = area.x + (area.w - total) / 2;
  const h = Math.max(...regions.map((r) => r.h)) * s;
  const y = area.y + (area.h - h) / 2;
  const boxes = regions.map((r) => {
    const b = { x, y, w: r.w * s, h: r.h * s };
    x += r.w * s + gap;
    return b;
  });
  return { boxes, s };
}

/** Panels one above another at one zoom: left edges aligned, the stack centred. */
export function stackBoxes(regions: Region[], area: Box, gap = 28, maxS = 2.4): { boxes: Box[]; s: number } {
  const s = Math.min(maxS, area.w / Math.max(...regions.map((r) => r.w)), (area.h - gap * (regions.length - 1)) / regions.reduce((a, r) => a + r.h, 0));
  const total = regions.reduce((a, r) => a + r.h * s, 0) + gap * (regions.length - 1);
  const w = Math.max(...regions.map((r) => r.w)) * s;
  const x = area.x + (area.w - w) / 2;
  let y = area.y + (area.h - total) / 2;
  const boxes = regions.map((r) => {
    const b = { x, y, w: r.w * s, h: r.h * s };
    y += r.h * s + gap;
    return b;
  });
  return { boxes, s };
}

/** Four equal panels in a 2 × 2 grid; each region is widened to its cell's aspect. */
export function gridBoxes(area: Box, gap = 28): Box[] {
  const w = (area.w - gap) / 2, h = (area.h - gap) / 2;
  return [0, 1, 2, 3].map((i) => ({ x: area.x + (i % 2) * (w + gap), y: area.y + Math.floor(i / 2) * (h + gap), w, h }));
}

/** Widens a region about its centre to a box's aspect, kept inside the page. */
export function coverRegion(r: Region, box: { w: number; h: number }, page = { w: 1920, h: 1080 }): Region {
  const a = box.w / box.h;
  let w = r.w, h = r.h;
  if (w / h < a) w = h * a; else h = w / a;
  let x = r.x + r.w / 2 - w / 2, y = r.y + r.h / 2 - h / 2;
  x = Math.max(0, Math.min(x, page.w - w));
  y = Math.max(0, Math.min(y, page.h - h));
  return { x, y, w, h };
}

export const Accent: React.FC<{ cam: { x: number; y: number; s: number }; box: { w: number; h: number }; region: Region; t: number; pad?: number }> = ({ cam, box, region, t, pad = 7 }) => {
  if (t <= 0) return null;
  const x0 = box.w / 2 + (region.x - cam.x) * cam.s - pad;
  const y0 = box.h / 2 + (region.y - cam.y) * cam.s - pad;
  const w = region.w * cam.s + pad * 2, h = region.h * cam.s + pad * 2;
  const grow = 0.92 + 0.08 * ease("out", t);
  return (
    <div
      style={{
        position: "absolute",
        left: x0 + (w * (1 - grow)) / 2,
        top: y0 + (h * (1 - grow)) / 2,
        width: w * grow,
        height: h * grow,
        borderRadius: 9,
        border: `2px solid ${C.lime}`,
        boxShadow: "0 0 0 1px rgba(228,235,157,0.16)",
        opacity: Math.min(1, t * 1.4),
      }}
    />
  );
};

/** A label on the ground: the product's own name for what is shown. */
export const PaneLabel: React.FC<{ text: string; ground: Ground; t: number; x: number; y: number; size?: number; align?: "left" | "right" }> = ({ text, ground, t, x, y, size = 21, align = "left" }) => {
  const a = prog(t, 2, 12, "land");
  return (
    <div
      style={{
        position: "absolute",
        left: align === "left" ? x : undefined,
        right: align === "right" ? 1920 - x : undefined,
        top: y,
        fontFamily: F.sans,
        fontWeight: 600,
        fontSize: size,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        color: GROUND[ground].sub,
        whiteSpace: "nowrap",
        opacity: a,
        transform: `translateY(${(1 - a) * 8}px)`,
      }}
    >
      {text}
    </div>
  );
};

/**
 * One panel: a region of a capture in an output box. `t` is frames since the
 * split started; the panel enters at `enterAt` and lives until `dur`.
 */
export const Panel: React.FC<{
  pane: PaneSpec;
  box: Box;
  /** output px per CSS px; default fits the region's width to the box */
  s?: number;
  t: number;
  dur: number;
  ground: Ground;
  from: number;
  enterAt: number;
  enter?: "rise" | "cut" | "left" | "right";
  radius?: number;
  labelSize?: number;
}> = ({ pane, box, s, t, dur, ground, from, enterAt, enter = "rise", radius = 14, labelSize = 21 }) => {
  if (t < enterAt) return null;
  const region = coverRegion(pane.region, box);
  const z0 = s ?? box.w / region.w;
  const life = prog(t, enterAt, dur, "lin");
  const cam = {
    x: region.x + region.w / 2 + (pane.drift?.x ?? 0) * life,
    y: region.y + region.h / 2 + (pane.drift?.y ?? 0) * life,
    s: z0 * mix(1, pane.push ?? 1.03, life),
  };
  // on its first frame a panel is already half in, so a cut never shows bare ground
  const a = enter === "cut" ? 1 : prog(t, enterAt - 2, enterAt + 7, "land");
  const dx = enter === "left" ? -60 : enter === "right" ? 60 : 0;
  const dy = enter === "rise" ? 22 : 0;
  const accentT = pane.accent ? prog(t, enterAt + (pane.accentAt ?? 9), enterAt + (pane.accentAt ?? 9) + 8, "land") * (1 - prog(t, dur - 8, dur, "lin")) : 0;
  const local = { x: 0, y: 0, w: box.w, h: box.h };
  const ivory = ground === "ivory";
  const shot = (
    <Shot source={pane.take} cam={webCam(pane.take, cam)} box={local} radius={radius} border={!ivory} shadow={ivory ? 0.5 : 0.85} startFrom={pane.startFrom ?? 0} rate={pane.rate ?? 1}>
      {pane.redact && <Redact cam={cam} box={local} regions={pane.redact} />}
      {pane.accent && <Accent cam={cam} box={local} region={pane.accent} t={accentT} />}
    </Shot>
  );
  return (
    <div style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, opacity: a, transform: `translate(${(1 - a) * dx}px, ${(1 - a) * dy}px)` }}>
      {pane.take.video ? (
        <Sequence from={from + enterAt} layout="none">
          {shot}
        </Sequence>
      ) : (
        shot
      )}
      {pane.label && <PaneLabel text={pane.label} ground={ground} t={t - enterAt} x={2} y={-labelSize * 1.85} size={labelSize} />}
    </div>
  );
};

/** The chapter's ground, a full-frame colour. */
export const GroundFill: React.FC<{ ground: Ground }> = ({ ground }) => <div style={{ position: "absolute", inset: 0, background: GROUND[ground].bg }} />;

/** The chapter's name, kept on screen across its quick inserts. */
export const ChapterTag: React.FC<{ text: string; ground: Ground; t: number; x?: number; y?: number; size?: number }> = ({ text, ground, t, x = 72, y = 48, size = 22 }) => {
  const a = prog(t, 0, 10, "out");
  const g = GROUND[ground];
  return (
    <div style={{ position: "absolute", left: x - 14, top: y - 9, padding: "9px 16px 9px 14px", borderRadius: 10, background: g.bg, display: "flex", alignItems: "center", gap: 14, opacity: a, fontFamily: F.sans, fontWeight: 600, fontSize: size, letterSpacing: "0.12em", textTransform: "uppercase", color: g.ink }}>
      <span style={{ width: 24, height: 3, borderRadius: 2, background: ground === "ivory" ? C.green : C.lime, display: "inline-block" }} />
      {text}
    </div>
  );
};

export type SplitKind = "one" | "row" | "stack" | "grid";

/**
 * A split of panels between two film frames on a ground. Panels enter
 * `stagger` frames apart (or at their own enterAt).
 */
export const Split: React.FC<{
  f: number;
  from: number;
  to: number;
  ground: Ground;
  kind: SplitKind;
  panes: PaneSpec[];
  area?: Box;
  gap?: number;
  stagger?: number;
  enter?: "rise" | "cut" | "left" | "right";
  labelSize?: number;
  /** draw the ground (off when a split sits over another picture) */
  fill?: boolean;
  /** the largest zoom (output px per CSS px) a row or stack may use; 2x captures stay sharp to about 2.4 */
  maxS?: number;
}> = ({ f, from, to, ground, kind, panes, area = { x: 96, y: 150, w: 1728, h: 850 }, gap = 32, stagger = 6, enter = "rise", labelSize, fill = true, maxS = 2.8 }) => {
  if (f < from || f >= to) return null;
  const t = f - from;
  const dur = to - from;
  let boxes: Box[];
  let s: number | undefined;
  if (kind === "one") boxes = [fitBox(panes[0].region, area, maxS)];
  else if (kind === "row") ({ boxes, s } = rowBoxes(panes.map((p) => p.region), area, gap, maxS));
  else if (kind === "stack") ({ boxes, s } = stackBoxes(panes.map((p) => p.region), area, gap, maxS));
  else boxes = gridBoxes(area, gap);
  return (
    <>
      {fill && <GroundFill ground={ground} />}
      {panes.map((p, i) => (
        <Panel key={i} pane={p} box={boxes[i]} s={kind === "grid" || kind === "one" ? undefined : s} t={t} dur={dur} ground={ground} from={from} enterAt={p.enterAt ?? i * stagger} enter={enter} labelSize={labelSize} />
      ))}
    </>
  );
};

/** A full-frame web capture under a keyed CSS camera (keys in film frames). */
export const Full: React.FC<{
  f: number;
  from: number;
  to: number;
  take: Take;
  keys: CamKey[];
  startFrom?: number;
  rate?: number;
  redact?: Region[];
  W?: number;
  H?: number;
  children?: (cam: { x: number; y: number; s: number }, box: Box) => React.ReactNode;
}> = ({ f, from, to, take, keys, startFrom = 0, rate = 1, redact = [ACCOUNT_CHIP], W = 1920, H = 1080, children }) => {
  if (f < from || f >= to) return null;
  const cam = camAt(keys, f);
  const box = { x: 0, y: 0, w: W, h: H };
  const shot = (
    <Shot source={take} cam={webCam(take, cam)} box={box} startFrom={startFrom} rate={rate}>
      {redact.length > 0 && <Redact cam={cam} box={box} regions={redact} />}
      {children?.(cam, box)}
    </Shot>
  );
  return take.video ? (
    <Sequence from={from} layout="none">
      {shot}
    </Sequence>
  ) : (
    shot
  );
};

export { prog, mix, ease };
export type { Ease };
