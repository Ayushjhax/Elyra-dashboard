import React from "react";
import cues from "../cues.json";
import { Backdrop } from "../components/Backdrop";
import { Device, type DeviceT } from "../components/Device";
import { PhoneScreen } from "../components/PhoneScreen";
import { Redact, Shot } from "../components/Shot";
import { Title } from "../components/Type";
import { webCam } from "../lib/cam";
import { ease, mix } from "../lib/motion";
import { GEO, PHONE, WEB } from "../shots";
import { C, type Layout } from "../theme";

/* ---------------------------------------------------------------------------
   2700–3000 · Both screens, one composition. "Make your own call."

   The terminal (the live workspace on SOL) and the handset (the same SOL
   market) come together and the motion resolves by 2900, then holds still
   into the breath before the last downbeat (2985–2999).
--------------------------------------------------------------------------- */

export const Together: React.FC<{ L: Layout; f: number }> = ({ L, f }) => {
  const A = cues.together;
  if (f < A || f >= cues.endCard) return null;
  const wide = L.id === "wide";
  const t = ease("land", (f - A) / 150);
  const desk = WEB.together;
  // the terminal as a floating screen, the handset in front of its right edge
  const screen = wide
    ? { x: mix(150, 120, t), y: mix(190, 170, t), w: mix(1300, 1240, t), h: mix(731, 698, t) }
    : { x: mix(60, 56, t), y: mix(340, 330, t), w: mix(960, 968, t), h: mix(540, 545, t) };
  const dev: DeviceT = wide
    ? { x: mix(1640, 1540, t), y: mix(600, 588, t), s: mix(0.27, 0.285, t), ry: mix(-16, -11, t), rx: 3 }
    : { x: mix(760, 740, t), y: mix(1250, 1225, t), s: mix(0.24, 0.255, t), ry: mix(-12, -8, t), rx: 3 };
  const cssCam = { x: 960, y: 540, s: screen.w / 1920 };
  const cam = webCam(desk, cssCam);
  return (
    <>
      <Backdrop W={L.W} H={L.H} glowX={wide ? 900 : 540} glowY={wide ? 560 : 900} />
      <div style={{ position: "absolute", left: screen.x, top: screen.y, width: screen.w, height: screen.h, transform: `perspective(2400px) rotateY(${mix(6, 4, t)}deg)`, transformOrigin: "0 50%" }}>
        <Shot source={desk} cam={cam} box={{ x: 0, y: 0, w: screen.w, h: screen.h }} radius={14} border shadow={1}>
          <Redact cam={cssCam} box={{ x: 0, y: 0, w: screen.w, h: screen.h }} regions={[GEO.walletChip]} />
        </Shot>
      </div>
      <Device t={dev} status="asset" time="12:41">
        <PhoneScreen take={PHONE.endScreen} at={A} startFrom={9 * 60} />
      </Device>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: wide
            ? `linear-gradient(180deg, rgba(16,23,16,0) 70%, rgba(16,23,16,0.85) 92%, ${C.base} 100%)`
            : `linear-gradient(180deg, ${C.base} 0%, rgba(16,23,16,0) 12%)`,
        }}
      />
      <Title
        text="Make your own call."
        f={f}
        inAt={A + 40}
        outAt={cues.endCard}
        x={wide ? 120 : 84}
        y={wide ? 914 : 150}
        size={wide ? 96 : 100}
        maxWidth={wide ? undefined : 920}
      />
    </>
  );
};

