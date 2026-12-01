import React from "react";
import { Img, staticFile } from "remotion";
import cues from "../cues.json";
import { ACCOUNT_CHIP, GroundFill } from "../components/Layout";
import { Device, type DeviceT } from "../components/Device";
import { Redact, Shot } from "../components/Shot";
import { webCam } from "../lib/cam";
import { mix, prog } from "../lib/motion";
import { PHONE, WEB } from "../shots";
import { C, F } from "../theme";

/* ---------------------------------------------------------------------------
   4032–4320 · The close, held 4.8 s.

   Everything arrives on the downbeat: the emblem (mobile/assets/images/
   elyra-emblem.png) and the wordmark, the web workspace beside the Seeker
   (showing its own dApp Store listing), "Live on Solana dApp Store", the
   official badge (mobile/assets/dapp.png, 696 × 273, uniformly scaled, no
   filter or crop) and getelyra.xyz. The live wording rests on the Seeker's
   store search captured on 1 Dec 2026 (captures/phone/n06-store).
--------------------------------------------------------------------------- */

const E = cues.close;
const BADGE_W = 696;
const BADGE_H = 273;

export const Close: React.FC<{ f: number }> = ({ f }) => {
  if (f < E) return null;
  const a = prog(f, E - 3, E + 7, "out"); // already a third in on the downbeat
  const settle = mix(1.03, 1, prog(f, E, E + 28, "land"));
  const drift = prog(f, E, 4320, "lin");
  const ws = { x: 96, y: 214, w: 1110, h: 1110 * (1080 / 1920) };
  const cam = { x: 960, y: 540, s: (ws.w / 1920) * mix(1, 1.015, drift) };
  const device: DeviceT = { x: 1196, y: 552, s: 0.31 * settle, ry: mix(-9, -6, drift), rx: 2 };
  return (
    <>
      <GroundFill ground="forest" />
      <div style={{ position: "absolute", left: ws.x, top: ws.y, width: ws.w, height: ws.h, opacity: a, transform: `scale(${settle})`, transformOrigin: "100% 50%" }}>
        <Shot source={WEB.workspace} cam={webCam(WEB.workspace, cam)} box={{ x: 0, y: 0, w: ws.w, h: ws.h }} radius={14} border shadow={0.9}>
          <Redact cam={cam} box={{ x: 0, y: 0, w: ws.w, h: ws.h }} regions={[ACCOUNT_CHIP]} />
        </Shot>
      </div>
      <div style={{ position: "absolute", inset: 0, opacity: a }}>
        <Device t={device} status="asset" time="12:41" shadow={1}>
          <Img src={staticFile(PHONE.store.src)} style={{ position: "absolute", left: 0, top: 0, width: 1200, height: 2520 }} />
        </Device>
      </div>
      <div style={{ position: "absolute", left: 96, top: 82, display: "flex", alignItems: "center", gap: 20, opacity: a }}>
        <Img src={staticFile("brand/elyra-emblem.png")} style={{ width: 74, height: 74 }} />
        <div style={{ fontFamily: F.serif, fontSize: 64, color: C.ivory, lineHeight: 1, letterSpacing: "-0.01em" }}>Elyra</div>
      </div>
      <div style={{ position: "absolute", left: 1452, top: 238, opacity: a, transform: `scale(${settle})`, transformOrigin: "0 0" }}>
        {["Live on", "Solana", "dApp Store"].map((w) => (
          <div key={w} style={{ fontFamily: F.display, fontWeight: 600, fontSize: 84, lineHeight: 1.02, letterSpacing: "-0.02em", color: C.ivory }}>
            {w}
          </div>
        ))}
        <Img src={staticFile("brand/dapp.png")} style={{ marginTop: 44, width: BADGE_W * 0.56, height: BADGE_H * 0.56, display: "block" }} />
        <div style={{ marginTop: 34, fontFamily: F.sans, fontWeight: 500, fontSize: 32, color: C.stone, letterSpacing: "0.01em" }}>getelyra.xyz</div>
      </div>
    </>
  );
};
