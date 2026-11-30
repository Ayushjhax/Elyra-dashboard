import React, { useEffect, useState } from "react";
import { AbsoluteFill, Img, continueRender, delayRender, staticFile } from "remotion";
import { Backdrop } from "./components/Backdrop";
import { Device } from "./components/Device";
import { PhoneScreen } from "./components/PhoneScreen";
import { Redact, Shot } from "./components/Shot";
import { loadFonts } from "./fonts";
import { webCam } from "./lib/cam";
import { GEO, PHONE, WEB } from "./shots";
import { C, F, TALL, WIDE } from "./theme";

/* ---------------------------------------------------------------------------
   The launch thumbnail: the film's question, the terminal holding the cited
   answer, and the handset holding the alert at the same level. Real captures
   only (the answer and the alert draft from the film's own takes).
--------------------------------------------------------------------------- */

export const Thumbnail: React.FC<{ layout: "wide" | "tall" }> = ({ layout }) => {
  const [handle] = useState(() => delayRender("fonts"));
  useEffect(() => {
    loadFonts().then(() => continueRender(handle));
  }, [handle]);
  const wide = layout === "wide";
  const L = wide ? WIDE : TALL;
  const screen = wide ? { x: 96, y: 322, w: 1220, h: 686 } : { x: 48, y: 620, w: 984, h: 553 };
  const cssCam = wide ? { x: 1180, y: 600, s: screen.w / 1100 } : { x: 1300, y: 600, s: screen.w / 880 };
  const dev = wide ? { x: 1560, y: 578, s: 0.36, ry: -12, rx: 3 } : { x: 730, y: 1330, s: 0.36, ry: -10, rx: 3 };
  return (
    <AbsoluteFill style={{ background: C.base }}>
      <Backdrop W={L.W} H={L.H} glowX={wide ? 1200 : 540} glowY={wide ? 640 : 1100} />
      <div style={{ position: "absolute", left: screen.x, top: screen.y, width: screen.w, height: screen.h, transform: "perspective(2400px) rotateY(5deg)", transformOrigin: "0 50%" }}>
        <Shot source={WEB.answer} cam={webCam(WEB.answer, cssCam)} box={{ x: 0, y: 0, w: screen.w, h: screen.h }} radius={14} border shadow={1}>
          <Redact cam={cssCam} box={{ x: 0, y: 0, w: screen.w, h: screen.h }} regions={[GEO.walletChip]} />
        </Shot>
      </div>
      <Device t={dev} status="asset" time="1:17">
        <PhoneScreen take={PHONE.alert} at={0} startFrom={10 * 60} />
      </Device>
      <div
        style={{
          position: "absolute",
          left: wide ? 96 : 64,
          top: wide ? 70 : 150,
          width: wide ? 1300 : 960,
          fontFamily: F.display,
          fontWeight: 600,
          fontSize: wide ? 112 : 118,
          lineHeight: 1.02,
          letterSpacing: "-0.025em",
          color: C.ivory,
        }}
      >
        What would change your mind?
      </div>
      <div style={{ position: "absolute", left: wide ? 100 : 68, top: wide ? 1022 : 1790, display: "flex", alignItems: "center", gap: 14 }}>
        <Img src={staticFile("brand/elyra-emblem.png")} style={{ width: 44, height: 44 }} />
        <div style={{ fontFamily: F.serif, fontSize: 38, color: C.ivory, lineHeight: 1 }}>Elyra</div>
      </div>
    </AbsoluteFill>
  );
};
