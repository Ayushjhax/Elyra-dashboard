import { color, palette } from "../../../lib/tokens";

/* ---------------------------------------------------------------------------
   The film's colours come from the product: lib/tokens.ts is the Android
   app's mirror of app/globals.css, which transcribes docs/ELYRA_BRAND.md.
   Nothing here restates a brand value.

   The only values the film owns are its hardware (the handset's graphite
   body) and light. Neither is product UI.
--------------------------------------------------------------------------- */

export const C = {
  base: color["surface-base"], // #101710, the app's dark forest
  panel: color["surface-panel"], // #182117
  raised: color["surface-raised"], // #1E281C
  active: color["surface-active"], // #2E5129, Elyra Green
  border: color["border-subtle"], // #33402D
  borderStrong: color["border-strong"],
  borderAccent: color["border-accent"],
  ivory: color["text-primary"], // #F7F8EA
  stone: palette.stone, // #B8BAA8
  secondary: color["text-secondary"],
  muted: color["text-muted"],
  lime: palette["elyra-lime"], // #E4EB9D, the agent layer
  citron: color.accent, // #D2DC76
  onAccent: color["text-on-accent"],
  positive: color.positive,
  negative: color.negative,
  moss: palette.moss,
  sage: palette.sage,
  olive: palette.olive,
  ink: palette.ink,
} as const;

/** Film-only values: the handset's body and light, never UI. */
export const FILM = {
  graphite: "#1a1c1a",
  graphiteEdge: "#3a3e39",
  graphiteDeep: "#0a0b0a",
  scrim: "rgba(10, 14, 10, 0.72)",
} as const;

export const F = {
  display: "Fustat",
  sans: "General Sans",
  serif: "DM Serif Display",
} as const;

export const FPS = 60;
export const FRAMES = 3300;

/* 144 BPM, 4/4: one beat = 25 frames, one bar = 100 frames at 60 fps. */
export const BEAT = 25;
export const BAR = 100;

export type Layout = { id: "wide" | "tall"; W: number; H: number };
export const WIDE: Layout = { id: "wide", W: 1920, H: 1080 };
export const TALL: Layout = { id: "tall", W: 1080, H: 1920 };
