import type { Take } from "../shots";
import { camAt, type Cam, type CamKey } from "./motion";

/* ---------------------------------------------------------------------------
   Cameras on the website are written in its CSS pixels (the 1920 × 1080
   viewport every web capture was taken at) and a zoom, output pixels per CSS
   pixel. The same key then frames a 1x take (1920 × 1080), a 2x still or
   sequence (3840 × 2160), or a capture of part of the page (a take with a
   `css` rect), identically: a part laid over a whole lines up to the pixel.
--------------------------------------------------------------------------- */

export const VIEWPORT_W = 1920;

/** A web camera (CSS px, zoom) as a Shot camera for this source. */
export function webCam(src: Take, c: Cam): Cam {
  const css = src.css ?? { x: 0, y: 0, w: VIEWPORT_W };
  const k = src.w / css.w;
  return { x: (c.x - css.x) * k, y: (c.y - css.y) * k, s: c.s / k };
}

/** Keyed web camera at frame f, for this source. */
export function webCamAt(src: Take, keys: CamKey[], f: number): Cam {
  return webCam(src, camAt(keys, f));
}

/** The zoom that fits a CSS region's width (or height) into an output box. */
export function fit(region: { w: number; h: number }, box: { w: number; h: number }, mode: "w" | "h" | "contain" | "cover" = "contain"): number {
  const zw = box.w / region.w, zh = box.h / region.h;
  if (mode === "w") return zw;
  if (mode === "h") return zh;
  return mode === "contain" ? Math.min(zw, zh) : Math.max(zw, zh);
}

/** Keeps a CSS camera from showing past the viewport's edges at its zoom. */
export function clampCam(c: Cam, box: { w: number; h: number }, view = { w: 1920, h: 1080 }): Cam {
  const hw = box.w / 2 / c.s, hh = box.h / 2 / c.s;
  const x = hw * 2 >= view.w ? view.w / 2 : Math.min(Math.max(c.x, hw), view.w - hw);
  const y = hh * 2 >= view.h ? view.h / 2 : Math.min(Math.max(c.y, hh), view.h - hh);
  return { x, y, s: c.s };
}
