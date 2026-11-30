import React from "react";
import cues from "../cues.json";
import { Backdrop } from "../components/Backdrop";
import { Device, SCREEN_H, STATUS, type DeviceT } from "../components/Device";
import { PhoneScreen } from "../components/PhoneScreen";
import { Title } from "../components/Type";
import { ease, mix, prog } from "../lib/motion";
import { PHONE, TAKE } from "../shots";
import { type Layout } from "../theme";

/* ---------------------------------------------------------------------------
   2200–2700 · On the Seeker: the price alert, then a Research insert.

   2200–2250  SOL on the phone, 1H.
   2250       A clean tap on the alert control (the take's own bell tap): the
              sheet, with the app's suggestion ("two per cent above").
   2361–2392  The number pad: the film's level typed under it.
   2392–2550  The pad drops: "Rises above · 71.1333", the longest hold, the
              handset pushing in so the threshold reads. A draft: never set.
   2550–2700  Research on the phone: a saved report (insert1), then closer on
              it (insert2).

   The typing itself happens under the pad, so the take's four seconds of
   unchanged picture are cut (2392 joins the frame before the pad drops).
--------------------------------------------------------------------------- */

const FPS = 60;
/** Film frame where the second piece (the pad dropping) starts. */
const JOIN = 2392;

export const Alert: React.FC<{ L: Layout; f: number }> = ({ L, f }) => {
  if (f < cues.alert || f >= cues.together) return null;
  const wide = L.id === "wide";
  const settle = ease("land", (f - cues.alert) / 40);
  const drift = prog(f, cues.alert, cues.together, "lin");
  // the handset moves over to make room for the line, then pushes in on the held draft
  const push = ease("io", (f - (JOIN + 14)) / 80) * (f < cues.insert1 ? 1 : 0);
  const fieldY = 1704; // app px: "Alert price in USD"
  const base: DeviceT = wide
    ? { x: mix(960, 1300, settle), y: 546, s: mix(0.315, 0.335, settle), ry: mix(-6, -12, settle) + 3 * drift, rx: 3 }
    : { x: 540, y: mix(940, 1040, settle), s: mix(0.4, 0.38, settle), ry: mix(-6, -4, settle), rx: 2.5 };
  const s2 = wide ? 0.5 : 0.56;
  const target = { x: wide ? 1290 : 540, y: (wide ? 560 : 1100) - (STATUS + fieldY - SCREEN_H / 2) * s2 };
  const ins2 = ease("io", (f - cues.insert2) / 40) * (f >= cues.insert2 ? 1 : 0);
  const reportY = 1650; // app px: the saved report card
  const target2 = { x: wide ? 1290 : 540, y: (wide ? 560 : 1100) - (STATUS + reportY - SCREEN_H / 2) * s2 };
  const dev: DeviceT = f < cues.insert1
    ? { x: mix(base.x, target.x, push), y: mix(base.y, target.y, push), s: mix(base.s, s2, push), ry: mix(base.ry ?? 0, -5, push), rx: mix(base.rx ?? 0, 1.5, push) }
    : { x: mix(base.x, target2.x, ins2), y: mix(base.y, target2.y, ins2), s: mix(base.s, s2, ins2), ry: mix(base.ry ?? 0, -5, ins2), rx: mix(base.rx ?? 0, 1.5, ins2) };
  const tap = Math.max(0, 1 - Math.abs(f - cues.alertTap) / 8);
  const insIn = prog(f, cues.insert1 - 4, cues.insert1 + 8, "whip");
  return (
    <>
      <Backdrop W={L.W} H={L.H} glowX={dev.x} glowY={Math.min(L.H - 200, Math.max(200, dev.y))} />
      <Device t={{ ...dev, s: dev.s * (1 - 0.006 * tap) }} status="asset" time="1:17">
        {f < JOIN ? (
          <PhoneScreen take={PHONE.alert} at={cues.alert} startFrom={(TAKE.alert.bell - (cues.alertTap - cues.alert) / FPS) * FPS} until={JOIN} />
        ) : f < cues.insert1 ? (
          <PhoneScreen take={PHONE.alert} at={JOIN} startFrom={(TAKE.alert.padDown - 0.12) * FPS} until={cues.insert1} />
        ) : (
          <div style={{ position: "absolute", inset: 0, transform: `translateX(${(1 - insIn) * 160}px)`, opacity: 0.35 + 0.65 * insIn }}>
            <PhoneScreen take={PHONE.research} at={cues.insert1 - 4} startFrom={0} until={cues.together} />
          </div>
        )}
      </Device>
      <Title
        text="Set a price alert."
        f={f}
        inAt={cues.alertTap + 6}
        outAt={wide ? cues.insert1 - 14 : JOIN}
        x={wide ? 112 : 84}
        y={wide ? 400 : 190}
        size={wide ? 92 : 96}
        maxWidth={wide ? 640 : 920}
      />
    </>
  );
};
