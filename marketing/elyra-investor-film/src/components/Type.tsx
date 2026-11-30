import React from "react";
import { C, F } from "../theme";
import { ease, prog } from "../lib/motion";

/* ---------------------------------------------------------------------------
   The film's words. Fustat for the four lines the film says aloud on screen,
   General Sans for small labels, both in sentence case (docs/ELYRA_BRAND.md).
   Lines rise out of a mask on the brand's ease and leave the same way, so
   type never fades in as a block.
--------------------------------------------------------------------------- */

export const Title: React.FC<{
  text: string;
  f: number;
  /** frame the first word starts rising, and the frame it starts to leave */
  inAt: number;
  outAt?: number;
  x: number;
  y: number;
  size?: number;
  align?: "left" | "center";
  maxWidth?: number;
  color?: string;
  /** frames between words */
  stagger?: number;
  weight?: number;
}> = ({ text, f, inAt, outAt = 1e9, x, y, size = 92, align = "left", maxWidth, color = C.ivory, stagger = 3, weight = 600 }) => {
  const words = text.split(" ");
  const out = prog(f, outAt, outAt + 14, "in");
  if (f < inAt - 1 || out >= 1) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: align === "center" ? x - (maxWidth ?? 1600) / 2 : x,
        top: y,
        width: maxWidth ?? (align === "center" ? 1600 : undefined),
        display: "flex",
        flexWrap: "wrap",
        justifyContent: align === "center" ? "center" : "flex-start",
        columnGap: size * 0.26,
        rowGap: size * 0.02,
        fontFamily: F.display,
        fontWeight: weight,
        fontSize: size,
        lineHeight: 1.08,
        letterSpacing: "-0.02em",
        color,
      }}
    >
      {words.map((w, i) => {
        const t = prog(f, inAt + i * stagger, inAt + i * stagger + 22, "land");
        const lift = (1 - t) * size * 0.9 + out * -size * 0.5;
        return (
          <span key={i} style={{ display: "inline-block", overflow: "hidden", paddingBottom: size * 0.12, marginBottom: -size * 0.12 }}>
            <span style={{ display: "inline-block", transform: `translateY(${lift}px)`, opacity: Math.min(1, t * 1.6) * (1 - out) }}>{w}</span>
          </span>
        );
      })}
    </div>
  );
};

/** A small anchored caption: an eyebrow-style label, for in-product names. */
export const Label: React.FC<{
  text: string;
  f: number;
  inAt: number;
  outAt?: number;
  x: number;
  y: number;
  size?: number;
  color?: string;
  align?: "left" | "center" | "right";
}> = ({ text, f, inAt, outAt = 1e9, x, y, size = 26, color = C.secondary, align = "left" }) => {
  const t = prog(f, inAt, inAt + 18, "land");
  const out = prog(f, outAt, outAt + 10, "in");
  if (t <= 0 || out >= 1) return null;
  const shift = align === "center" ? "-50%" : align === "right" ? "-100%" : "0";
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        transform: `translate(${shift}, ${(1 - t) * 14}px)`,
        fontFamily: F.sans,
        fontWeight: 500,
        fontSize: size,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        color,
        opacity: t * (1 - out),
        whiteSpace: "nowrap",
      }}
    >
      {text}
    </div>
  );
};

/** Opacity for a hard-edged scene: in over `fade` frames from a, out over `fade` frames to b. */
export function window(f: number, a: number, b: number, fade = 0): number {
  if (f < a || f >= b) return 0;
  if (fade <= 0) return 1;
  return Math.min(ease("out", (f - a) / fade), ease("out", (b - f) / fade), 1);
}
