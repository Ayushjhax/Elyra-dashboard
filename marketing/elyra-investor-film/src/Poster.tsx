import React, { useEffect, useState } from "react";
import { continueRender, delayRender, Img, staticFile } from "remotion";
import { ACCOUNT_CHIP, GroundFill } from "./components/Layout";
import { Device } from "./components/Device";
import { Redact, Shot } from "./components/Shot";
import { loadFonts } from "./fonts";
import { webCam } from "./lib/cam";
import { PHONE, WEB } from "./shots";
import { C, F } from "./theme";

/* The review poster: the proposition over the web terminal and the Seeker,
   both real captures (the workspace, 1 Dec; the Seeker's Markets screen). */
export const Poster: React.FC = () => {
  const [handle] = useState(() => delayRender("fonts"));
  useEffect(() => {
    loadFonts().then(() => continueRender(handle));
  }, [handle]);
  const ws = { x: 96, y: 300, w: 1240, h: 1240 * (1080 / 1920) };
  const cam = { x: 960, y: 540, s: ws.w / 1920 };
  const box = { x: 0, y: 0, w: ws.w, h: ws.h };
  return (
    <>
      <GroundFill ground="forest" />
      <div style={{ position: "absolute", left: 96, top: 76, display: "flex", alignItems: "center", gap: 18 }}>
        <Img src={staticFile("brand/elyra-emblem.png")} style={{ width: 64, height: 64 }} />
        <div style={{ fontFamily: F.serif, fontSize: 54, color: C.ivory, lineHeight: 1 }}>Elyra</div>
      </div>
      <div style={{ position: "absolute", left: 96, top: 168, fontFamily: F.display, fontWeight: 600, fontSize: 76, letterSpacing: "-0.02em", color: C.ivory }}>The AI trading terminal.</div>
      <div style={{ position: "absolute", left: ws.x, top: ws.y, width: ws.w, height: ws.h }}>
        <Shot source={WEB.workspace} cam={webCam(WEB.workspace, cam)} box={box} radius={14} border shadow={0.9}>
          <Redact cam={cam} box={box} regions={[ACCOUNT_CHIP]} />
        </Shot>
      </div>
      <Device t={{ x: 1530, y: 600, s: 0.3, ry: -8, rx: 2 }} status="asset" time="12:41" shadow={1}>
        <Img src={staticFile(PHONE.signals.src)} style={{ position: "absolute", left: 0, top: 0, width: 1200, height: 2520 }} />
      </Device>
      <div style={{ position: "absolute", right: 96, top: 92, fontFamily: F.sans, fontWeight: 600, fontSize: 22, letterSpacing: "0.12em", textTransform: "uppercase", color: C.stone }}>Investor film · 72 s</div>
    </>
  );
};
