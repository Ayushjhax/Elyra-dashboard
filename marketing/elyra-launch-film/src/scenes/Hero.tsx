import React from "react";
import cues from "../cues.json";
import { Backdrop } from "../components/Backdrop";
import { Device, SCREEN_H, SCREEN_W, STATUS, type DeviceT } from "../components/Device";
import { PhoneScreen } from "../components/PhoneScreen";
import { Shot } from "../components/Shot";
import { webCam } from "../lib/cam";
import { ease, mix, prog } from "../lib/motion";
import { MATCH, PHONE, TAKE, WEB } from "../shots";
import { C, type Layout } from "../theme";

/* ---------------------------------------------------------------------------
   1650–2200 · The handoff.

   1650–1688  The desktop SOL chart (19:41:58 UTC), framed on its prior-day
              pivot row so "P $71.1333" sits where the phone's will.
   1688–1700  The desktop frame closes into the Seeker's screen silhouette;
              the score drops its low end for this half beat.
   1700       Match cut: inside the silhouette the desktop becomes the phone's
              native SOL screen of the same minute, interval (1H) and pivots,
              its "P $71.1333" on the same spot at the same size.
   1700–1750  Pull back to the handset; one tactile thump as it lands (1750).
   1750–1950  The native SOL screen, held.
   1950–2200  SOL's native analysis on the phone: down to its decision brief,
              whose price structure names the same Pivot $71.1333. (The web
              conversation does not appear in the app, so the brief's other
              branch applies: stay on SOL and open its own analysis.)
--------------------------------------------------------------------------- */

export const HERO_FROM = 1650;
const FPS = 60;

/** Device transform: at the cut its matched point sits on MATCH.at at MATCH.cutScale; it then pulls back to the hold. */
function deviceAt(L: Layout, f: number): DeviceT {
  const wide = L.id === "wide";
  const big = MATCH.cutScale(L);
  const hold = wide ? 0.315 : 0.4;
  const cx = L.W / 2, cy = wide ? L.H / 2 + 6 : L.H * 0.49;
  const at = MATCH.at(L);
  // unrotated device of scale `big` whose matched point is on `at`
  const x0 = at.x - (MATCH.phone.x - SCREEN_W / 2) * big;
  const y0 = at.y - (STATUS + MATCH.phone.y - SCREEN_H / 2) * big;
  const t = ease("land", (f - cues.matchCut) / (cues.phoneReveal - cues.matchCut));
  if (f < cues.phoneReveal) {
    return { x: mix(x0, cx, t), y: mix(y0, cy, t), s: Math.exp(mix(Math.log(big), Math.log(hold), t)), ry: mix(0, -10, t), rx: mix(0, 3, t), rz: 0 };
  }
  // the hold, then (from 2080) a push toward the brief's price structure
  const d = prog(f, cues.phoneReveal, cues.alert, "lin");
  const p = ease("io", (f - 2080) / 90);
  const focusY = 1760; // app px: the brief's price structure block
  const s2 = wide ? 0.5 : 0.62;
  const yFocus = cy - (STATUS + focusY - SCREEN_H / 2) * s2 + (wide ? 0 : -120);
  return {
    x: wide ? mix(cx, cx + 120, p) : cx,
    y: mix(cy, yFocus, p),
    s: mix(hold, s2, p),
    ry: mix(-10, -6, d) * (1 - p) + -4 * p,
    rx: 3 * (1 - p) + 1.5 * p,
    rz: 0,
  };
}

/** The screen silhouette in output pixels for an unrotated device transform. */
function screenRect(t: DeviceT) {
  const w = SCREEN_W * t.s, h = SCREEN_H * t.s;
  return { x: t.x - w / 2, y: t.y - h / 2, w, h, r: 112 * t.s };
}

export const Hero: React.FC<{ L: Layout; f: number }> = ({ L, f }) => {
  if (f < HERO_FROM || f >= cues.alert) return null;
  const dev = deviceAt(L, f);

  if (f < cues.matchCut) {
    // the desktop chart, its matched point on MATCH.at, then the frame closing into the silhouette
    const target = screenRect(deviceAt(L, cues.matchCut));
    const close = ease("whip", (f - cues.dropFrom) / (cues.matchCut - cues.dropFrom));
    const clipX0 = Math.max(0, target.x), clipX1 = Math.min(L.W, target.x + target.w);
    const clipY0 = Math.max(0, target.y), clipY1 = Math.min(L.H, target.y + target.h);
    const box = {
      x: mix(0, clipX0, close),
      y: mix(0, clipY0, close),
      w: mix(L.W, clipX1 - clipX0, close),
      h: mix(L.H, clipY1 - clipY0, close),
    };
    const z = MATCH.desktopZoom(L) * (1 + 0.03 * (1 - prog(f, HERO_FROM, cues.matchCut, "out")));
    const at = MATCH.at(L);
    // camera centre so MATCH.desktop lands on `at`
    const cam = webCam(WEB.matchChart, { x: MATCH.desktop.x - (at.x - L.W / 2) / z, y: MATCH.desktop.y - (at.y - L.H / 2) / z, s: z });
    return (
      <>
        <div style={{ position: "absolute", inset: 0, background: C.base }} />
        <div style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, borderRadius: target.y >= 0 && target.y + target.h <= L.H ? mix(0, target.r, close) : 0, overflow: "hidden" }}>
          <div style={{ position: "absolute", left: -box.x, top: -box.y, width: L.W, height: L.H }}>
            <Shot source={WEB.matchChart} cam={cam} box={{ x: 0, y: 0, w: L.W, h: L.H }} />
          </div>
        </div>
      </>
    );
  }

  const nativeTo = cues.askOnPhone;
  const briefRate = 1.3;
  return (
    <>
      <Backdrop W={L.W} H={L.H} glowX={dev.x} glowY={dev.y} glow={prog(f, cues.matchCut, cues.phoneReveal, "out")} />
      <Device t={dev} status="asset" time="1:12" shadow={prog(f, cues.matchCut + 10, cues.phoneReveal, "out")}>
        {f < nativeTo ? (
          <PhoneScreen take={PHONE.sol} at={cues.matchCut} startFrom={MATCH.phoneStartFrom * FPS} until={nativeTo} />
        ) : (
          <PhoneScreen take={PHONE.brief} at={nativeTo} startFrom={(TAKE.brief.swipe1 - 0.3) * FPS} rate={briefRate} until={cues.alert} />
        )}
      </Device>
    </>
  );
};
