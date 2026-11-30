import { color, palette } from "../../../lib/tokens";

/* ---------------------------------------------------------------------------
   The film's colours come from the product: lib/tokens.ts is the Android
   app's mirror of app/globals.css, which transcribes docs/ELYRA_BRAND.md.
   Nothing here restates a brand value.

   The investor cut sets each product family on its own ground, all from the
   brand palette: warm Ivory around research, Deep Forest around trading,
   and Elyra Lime only for a brief accent on a real action.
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
  slate: palette.slate, // #5C5F52
  secondary: color["text-secondary"],
  muted: color["text-muted"],
  lime: palette["elyra-lime"], // #E4EB9D, the agent layer and the accent on a real action
  creamLime: palette["cream-lime"], // #F2F5D3
  citron: color.accent, // #D2DC76
  onAccent: color["text-on-accent"],
  positive: color.positive,
  negative: color.negative,
  moss: palette.moss,
  sage: palette.sage,
  mistSage: palette["mist-sage"],
  olive: palette.olive,
  khaki: palette.khaki,
  ink: palette.ink, // #15170F
  deepForest: palette["deep-forest"], // #1B3118
  green: palette["elyra-green"], // #2E5129
} as const;

/** The ground a chapter sits on (film framing, never UI). */
export type Ground = "forest" | "ivory" | "deep";
export const GROUND: Record<Ground, { bg: string; ink: string; sub: string; rule: string }> = {
  forest: { bg: C.base, ink: C.ivory, sub: C.stone, rule: C.border },
  deep: { bg: C.deepForest, ink: C.ivory, sub: C.mistSage, rule: C.green },
  ivory: { bg: C.ivory, ink: C.ink, sub: C.slate, rule: C.stone },
};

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
/* 150 BPM, 4/4: one beat = 24 frames, one bar = 96 frames; 45 bars. */
export const BEAT = 24;
export const BAR = 96;
export const FRAMES = 45 * BAR; // 4,320 = 72 s

export type Layout = { id: "wide" | "tall"; W: number; H: number };
export const WIDE: Layout = { id: "wide", W: 1920, H: 1080 };
export const TALL: Layout = { id: "tall", W: 1080, H: 1920 };
