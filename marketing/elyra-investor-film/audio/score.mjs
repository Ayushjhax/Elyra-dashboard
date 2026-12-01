// Elyra investor film: original score, UI foley and the closing voice line.
//
//   node audio/score.mjs
//
// Composed and synthesised here, in code, with no samples or third-party
// audio, so the film needs no music licence. The instruments, the reverb and
// delay and the master chain are the earlier Elyra films'
// (marketing/elyra-launch-film/audio/score.mjs); this cue is the investor
// cut's own: a tight breakbeat, warm bass, one simple motif, mechanical foley
// on the visible actions, five web punctuation hits and the handset drop.
//
// Grid: 150 BPM, 4/4. One beat = 24 frames, one 16th = 6 frames (0.1 s), one
// bar = 96 frames at 60 fps. 45 bars = 4,320 frames = 72 s. D minor, resolving
// to D major on the close (frame 4032), where the Elyra signature (D5, then
// A5 a beat later) returns. Every sync point is read from src/cues.json.
//
// Writes:
//   public/audio/investor-mix-live.wav        master with voice line 07 on the close
//   public/audio/investor-mix-prerelease.wav  the same without it
//   out/stems/*.wav                           drums, bass, synth, fx, ui-foley, vo, music-only, M&E
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SR, rng, midi, db, stereo, pan, Biquad, Saw, Square, freeverb, pingpong, compress, limit, writeWav } from "./dsp.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const CUE = JSON.parse(fs.readFileSync(path.join(root, "src", "cues.json"), "utf8"));
const VO_DIR = path.resolve(root, "../../output/elyra-launch-film/voiceover");
const OUT_DIR = path.join(root, "public", "audio");
const STEM_DIR = path.join(root, "out", "stems");
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(STEM_DIR, { recursive: true });

const FPS = 60, BPM = 150, FRAMES = 4320;
const N = Math.round((FRAMES / FPS) * SR); // 3,456,000 samples = 72.000 s
const STEP = 60 / BPM / 4; // a 16th note = 0.1 s
/** Seconds at bar (0-indexed; bar b starts on frame 96·b) and 16th step. */
const at = (bar, step = 0) => (bar * 16 + step) * STEP;
/** Seconds at a film frame. */
const fr = (f) => f / FPS;
const idx = (t) => Math.round(t * SR);
const rnd = rng(20261201);
const noise = () => rnd() * 2 - 1;

const STEMS = { drums: stereo(N), bass: stereo(N), synth: stereo(N), fx: stereo(N), ui: stereo(N) };
// Reverb and delay sends: the web act's pair stops in the rest before the
// handset (lowCut); the phone and the close have their own.
const REV_A = stereo(N), DLY_A = stereo(N);
const REV_B = stereo(N), DLY_B = stereo(N);
let REV = REV_A;
let DLY = DLY_A;
const duck = new Float32Array(N).fill(1);

function put(st, i, l, r) {
  if (i >= 0 && i < N) { st[0][i] += l; st[1][i] += r; }
}
function sendTo(bus, i, l, r, amt) {
  if (amt > 0 && i >= 0 && i < N) { bus[0][i] += l * amt; bus[1][i] += r * amt; }
}
function duckAt(t, depth) {
  const i0 = idx(t);
  const len = Math.round(0.2 * SR);
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const shape = tt < 0.003 ? tt / 0.003 : Math.exp(-(tt - 0.003) / 0.065);
    const g = 1 - depth * shape;
    const i = i0 + n;
    if (i < N && g < duck[i]) duck[i] = g;
  }
}

/* ------------------------------------------------------------- drums ---- */

function kick(t, vel = 1, o = {}) {
  const i0 = idx(t), len = Math.round((o.len ?? 0.5) * SR);
  const f0 = o.f0 ?? 158, f1 = o.f1 ?? 46, pd = o.pd ?? 0.03, ad = o.ad ?? 0.26;
  const hp = new Biquad().set("hp", 1800, 0.7);
  const lpc = new Biquad().set("lp", 8000, 0.7);
  let ph = 0;
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const f = f1 + (f0 - f1) * Math.exp(-tt / pd);
    ph += (2 * Math.PI * f) / SR;
    const env = (tt < 0.002 ? tt / 0.002 : 1) * Math.exp(-tt / ad);
    let s = Math.sin(ph) * env;
    if (tt < 0.008) s += lpc.run(hp.run(noise())) * 0.6 * (1 - tt / 0.008) * (o.click ?? 1);
    s = Math.tanh(s * (o.drive ?? 1.9)) / Math.tanh(o.drive ?? 1.9);
    put(STEMS.drums, i0 + n, s * vel * 0.8, s * vel * 0.8);
  }
  duckAt(t, (o.duck ?? 0.7) * Math.min(1, vel));
}

const HAT_F = [205.3, 304.4, 369.6, 522.7, 540, 800].map((x) => x * 2.3);
function hat(t, vel = 1, o = {}) {
  const open = o.open ?? false;
  const dec = open ? 0.13 : o.decay ?? 0.024;
  const len = Math.round((open ? 0.45 : 0.09) * SR);
  const i0 = idx(t);
  const hp = new Biquad().set("hp", 7000, 0.7);
  const bp = new Biquad().set("bp", o.tone ?? 10500, 0.9);
  const osc = HAT_F.map(() => new Square(rnd()));
  const [gl, gr] = pan(o.pan ?? 0.18);
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    let s = 0;
    for (let k = 0; k < 6; k++) s += osc[k].run(HAT_F[k]);
    s = s / 6 + noise() * 0.25;
    s = bp.run(hp.run(s));
    const env = (tt < 0.0006 ? tt / 0.0006 : 1) * Math.exp(-tt / dec);
    const v = s * env * vel * 2.9;
    put(STEMS.drums, i0 + n, v * gl, v * gr);
  }
}

/** Shaker: band-passed noise with a soft attack, for the inserts' top end. */
function shaker(t, vel = 1, p = -0.35) {
  const i0 = idx(t), len = Math.round(0.07 * SR);
  const bp = new Biquad().set("bp", 7600, 1.4);
  const [gl, gr] = pan(p);
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const env = Math.min(1, tt / 0.012) * Math.exp(-tt / 0.022);
    const v = bp.run(noise()) * env * vel * 0.9;
    put(STEMS.drums, i0 + n, v * gl, v * gr);
  }
}

/** Dry metallic percussion: a short FM strike. */
function metal(t, vel = 1, o = {}) {
  const f = o.f ?? 2350, i0 = idx(t), len = Math.round(0.08 * SR);
  const [gl, gr] = pan(o.pan ?? -0.3);
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const ix = 2.6 * Math.exp(-tt / 0.012);
    const s = Math.sin(2 * Math.PI * f * tt + ix * Math.sin(2 * Math.PI * f * 1.471 * tt));
    const env = (tt < 0.0005 ? tt / 0.0005 : 1) * Math.exp(-tt / (o.decay ?? 0.016));
    const v = s * env * vel * 0.58;
    put(STEMS.drums, i0 + n, v * gl, v * gr);
  }
}

function snare(t, vel = 1, o = {}) {
  const i0 = idx(t), len = Math.round(0.35 * SR);
  const bp = new Biquad().set("bp", o.tone ?? 4200, 0.6);
  const hp = new Biquad().set("hp", 900, 0.7);
  let ph = 0;
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const f = 168 + 60 * Math.exp(-tt / 0.012);
    ph += (2 * Math.PI * f) / SR;
    const body = Math.sin(ph) * Math.exp(-tt / 0.07) * 0.75;
    const nz = bp.run(hp.run(noise())) * Math.exp(-tt / (o.tail ?? 0.14)) * 1.6;
    let s = (body + nz) * (tt < 0.001 ? tt / 0.001 : 1);
    s = Math.tanh(s * 1.4);
    const v = s * vel * 1.05;
    put(STEMS.drums, i0 + n, v, v);
    sendTo(REV, i0 + n, v, v, o.rev ?? 0.12);
  }
}

function clap(t, vel = 1, o = {}) {
  const i0 = idx(t), len = Math.round(0.3 * SR);
  const bp = new Biquad().set("bp", 1500, 1.1);
  const [gl, gr] = pan(o.pan ?? 0.1);
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    let env = 0;
    for (const d of [0, 0.011, 0.023]) if (tt >= d) env += Math.exp(-(tt - d) / 0.006);
    env += tt > 0.023 ? Math.exp(-(tt - 0.023) / 0.1) * 0.6 : 0;
    const v = bp.run(noise()) * env * vel * 0.95;
    put(STEMS.drums, i0 + n, v * gl, v * gr);
    sendTo(REV, i0 + n, v * gl, v * gr, 0.18);
  }
}

/** Soft low pulse, the opening's heartbeat. */
function pulse(t, vel) {
  kick(t, vel, { f0: 92, f1: 41, pd: 0.05, ad: 0.18, click: 0, drive: 1.2, duck: 0.2 });
}

/* -------------------------------------------------------------- bass ---- */

function bassNote(t, dur, note, vel = 1, o = {}) {
  const f = midi(note);
  const i0 = idx(t), len = Math.round((dur + 0.08) * SR);
  const lp = new Biquad();
  const saw = new Saw(rnd());
  let ph = 0;
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    ph += (2 * Math.PI * f) / SR;
    const sub = Math.sin(ph);
    if (n % 32 === 0) lp.set("lp", (o.cut ?? 320) + (o.peak ?? 1100) * Math.exp(-tt / (o.cutDecay ?? 0.07)), 1.1);
    const mid = lp.run(saw.run(f));
    let s = Math.tanh(sub * 1.7) * 0.6 + mid * (o.grit ?? 0.5);
    const a = tt < 0.004 ? tt / 0.004 : 1;
    const r = tt > dur ? Math.exp(-(tt - dur) / 0.025) : 1;
    const d = o.decay ? 0.55 + 0.45 * Math.exp(-tt / o.decay) : 1;
    s *= a * r * d * vel * 0.62;
    put(STEMS.bass, i0 + n, s, s);
  }
}

/** Long sub drop for the impacts. */
function subDrop(t, vel = 1, o = {}) {
  const i0 = idx(t), len = Math.round((o.len ?? 1.8) * SR);
  let ph = 0;
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const f = (o.f1 ?? 31) + ((o.f0 ?? 78) - (o.f1 ?? 31)) * Math.exp(-tt / (o.glide ?? 0.32));
    ph += (2 * Math.PI * f) / SR;
    const env = (tt < 0.003 ? tt / 0.003 : 1) * Math.exp(-tt / (o.decay ?? 0.9));
    const s = Math.tanh(Math.sin(ph) * 1.6) * env * vel * 0.85;
    put(STEMS.fx, i0 + n, s, s);
  }
}

/* ------------------------------------------------------------- synth ---- */

function pluck(t, dur, note, vel, cutoff, p = 0) {
  const f = midi(note);
  const i0 = idx(t), len = Math.round((dur + 0.25) * SR);
  const a = new Saw(rnd()), b = new Saw(rnd()), sq = new Square(rnd());
  const lp = new Biquad();
  const [gl, gr] = pan(p);
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    if (n % 16 === 0) lp.set("lp", cutoff * (0.32 + 0.68 * Math.exp(-tt / 0.07)), 2.4);
    let s = a.run(f * 1.0035) + b.run(f * 0.9965) + sq.run(f / 2) * 0.35;
    s = lp.run(s * 0.33);
    const env = (tt < 0.002 ? tt / 0.002 : 1) * Math.exp(-tt / 0.15) * (tt > dur ? Math.exp(-(tt - dur) / 0.03) : 1);
    const v = s * env * vel * 1.15;
    put(STEMS.synth, i0 + n, v * gl, v * gr);
    sendTo(DLY, i0 + n, v * gl, v * gr, 0.32);
    sendTo(REV, i0 + n, v * gl, v * gr, 0.08);
  }
}

function pad(t0, t1, notes, level, bright = 1300, o = {}) {
  const att = o.att ?? 0.45, rel = o.rel ?? 0.9;
  const i0 = idx(t0), len = Math.round((t1 - t0 + rel + 0.05) * SR);
  const voices = [];
  for (const nt of notes) {
    for (const [cents, p] of [[-9, -0.7], [0, 0], [9, 0.7]]) {
      voices.push({ osc: new Saw(rnd()), f: midi(nt) * Math.pow(2, cents / 1200), g: pan(p) });
    }
  }
  const lpL = new Biquad(), lpR = new Biquad();
  const norm = 1 / Math.sqrt(voices.length);
  const dur = t1 - t0;
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    if (n % 64 === 0) {
      const c = bright * (1 + 0.12 * Math.sin(2 * Math.PI * 0.21 * tt)) * (o.open ? 1 + o.open * Math.min(1, tt / dur) : 1);
      lpL.set("lp", c, 0.7); lpR.set("lp", c * 1.04, 0.7);
    }
    let l = 0, r = 0;
    for (const v of voices) { const s = v.osc.run(v.f); l += s * v.g[0]; r += s * v.g[1]; }
    const env = Math.min(1, tt / att) * (tt > dur ? Math.exp(-(tt - dur) / (rel / 3)) : 1);
    const L = lpL.run(l * norm) * env * level * 1.4, R = lpR.run(r * norm) * env * level * 1.4;
    put(STEMS.synth, i0 + n, L, R);
    sendTo(REV, i0 + n, L, R, o.rev ?? 0.35);
  }
}

/** Low pressure drone for the opening (narrow, mono). */
function drone(t0, t1, level) {
  const i0 = idx(t0), len = Math.round((t1 - t0) * SR);
  const lp = new Biquad();
  const s1 = new Saw(0.1), s2 = new Saw(0.6);
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const p = tt / (t1 - t0);
    if (n % 64 === 0) lp.set("lp", 140 + 420 * p * p, 1.6);
    const trem = 1 - (0.2 + 0.4 * p) * (0.5 + 0.5 * Math.cos((2 * Math.PI * tt) / (STEP * 2)));
    let s = Math.sin(2 * Math.PI * midi(26) * tt) * 0.7 + lp.run(s1.run(midi(38)) * 0.5 + s2.run(midi(38) * 1.005) * 0.5) * 0.6;
    const fadeOut = Math.min(1, (len - n) / (0.02 * SR));
    s *= level * trem * Math.min(1, tt / 0.02) * (0.6 + 0.4 * p) * fadeOut;
    put(STEMS.bass, i0 + n, s, s);
  }
}

/** One sustained voice: the held note under "Make your own call." */
function held(t0, t1, note, level, o = {}) {
  const i0 = idx(t0), len = Math.round((t1 - t0 + (o.rel ?? 0.05)) * SR);
  const f = midi(note);
  const a = new Saw(rnd()), b = new Saw(rnd());
  const lp = new Biquad();
  const dur = t1 - t0;
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const p = Math.min(1, tt / dur);
    if (n % 64 === 0) lp.set("lp", (o.from ?? 700) + (o.to ?? 2200) * p * p, 0.9);
    const vib = 1 + 0.0025 * Math.sin(2 * Math.PI * 5.1 * tt) * Math.min(1, tt / 1.2);
    const s = lp.run((a.run(f * vib * 1.002) + b.run(f * vib * 0.998)) * 0.4) + Math.sin(2 * Math.PI * f * tt) * 0.3;
    const env = Math.min(1, tt / (o.att ?? 0.6)) * (0.55 + 0.45 * p) * (tt > dur ? Math.exp(-(tt - dur) / 0.012) : 1);
    const v = s * env * level;
    put(STEMS.synth, i0 + n, v * 0.98, v);
    sendTo(REV, i0 + n, v, v, 0.3);
  }
}

/** FM bell: the source tone and the launch signature share it. */
function bell(t, note, vel = 1, o = {}) {
  const f = midi(note);
  const i0 = idx(t), len = Math.round((o.len ?? 2.6) * SR);
  const [gl, gr] = pan(o.pan ?? 0);
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const ix = 2.4 * Math.exp(-tt / 0.18) + 0.35;
    const s =
      Math.sin(2 * Math.PI * f * tt + ix * Math.sin(2 * Math.PI * f * 2.0 * tt)) * 0.8 +
      Math.sin(2 * Math.PI * f * 2 * tt) * 0.16 * Math.exp(-tt / 0.4) +
      Math.sin(2 * Math.PI * f * 3.01 * tt) * 0.06 * Math.exp(-tt / 0.2);
    const env = (tt < 0.0015 ? tt / 0.0015 : 1) * Math.exp(-tt / (o.decay ?? 1.4));
    const v = s * env * vel * 0.42;
    put(STEMS.fx, i0 + n, v * gl, v * gr);
    sendTo(REV, i0 + n, v * gl, v * gr, o.rev ?? 0.32);
    sendTo(DLY, i0 + n, v * gl, v * gr, o.dly ?? 0.18);
  }
}

/* ---------------------------------------------------------- sound fx ---- */

function noiseBurst(t, dur, vel, cut, stem = STEMS.fx, rev = 0.3) {
  const i0 = idx(t), len = Math.round(dur * SR);
  const lp = new Biquad().set("lp", cut, 0.7);
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const v = lp.run(noise()) * Math.exp(-tt / (dur / 4)) * vel;
    put(stem, i0 + n, v, v * 0.96);
    sendTo(REV, i0 + n, v, v, rev);
  }
}

/** A mechanical UI click: two tight transients, the second softer. */
function click(f, vel = 0.7, o = {}) {
  const t = fr(f);
  const pitch = o.pitch ?? 1;
  const [gl, gr] = pan(o.pan ?? 0);
  for (const [d, g] of [[0, 1], [0.0065, 0.55]]) {
    const i0 = idx(t + d), len = Math.round(0.02 * SR);
    const bp = new Biquad().set("bp", 3300 * pitch, 2.2);
    for (let n = 0; n < len; n++) {
      const tt = n / SR;
      const s = bp.run(noise()) * Math.exp(-tt / 0.0028) * 1.4 +
        Math.sin(2 * Math.PI * 4300 * pitch * tt) * Math.exp(-tt / 0.0018) * 0.5 +
        Math.sin(2 * Math.PI * 950 * pitch * tt) * Math.exp(-tt / 0.005) * 0.25;
      const v = s * g * vel * 0.55;
      put(STEMS.ui, i0 + n, v * gl, v * gr);
    }
  }
}

/** A lighter pitched tick (send, focus marks). */
function tick(f, vel = 0.6, pitch = 1, p = 0) {
  const i0 = idx(fr(f)), len = Math.round(0.03 * SR);
  const [gl, gr] = pan(p);
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const s = Math.sin(2 * Math.PI * 1900 * pitch * tt) * Math.exp(-tt / 0.006) + noise() * Math.exp(-tt / 0.0015) * 0.4;
    const v = s * vel * 0.4;
    put(STEMS.ui, i0 + n, v * gl, v * gr);
  }
}

/** A keyboard key: a soft plastic tap with a low thock. */
function key(f, vel = 0.3, p = 0) {
  const i0 = idx(fr(f)), len = Math.round(0.04 * SR);
  const bp = new Biquad().set("bp", 2400 + 900 * rnd(), 1.8);
  const [gl, gr] = pan(p);
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const s = bp.run(noise()) * Math.exp(-tt / 0.0035) * 1.2 +
      Math.sin(2 * Math.PI * (330 + 40 * rnd()) * tt) * Math.exp(-tt / 0.009) * 0.45;
    const v = s * vel * 0.5;
    put(STEMS.ui, i0 + n, v * gl, v * gr);
  }
}

/** A clean glass tap on the phone. */
function tap(f, vel = 0.6, pitch = 1, p = 0) {
  const i0 = idx(fr(f)), len = Math.round(0.05 * SR);
  const [gl, gr] = pan(p);
  const hp = new Biquad().set("hp", 1500, 0.7);
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const s = Math.sin(2 * Math.PI * 2650 * pitch * tt) * Math.exp(-tt / 0.0045) * 0.8 +
      Math.sin(2 * Math.PI * 180 * pitch * tt) * Math.exp(-tt / 0.012) * 0.5 +
      hp.run(noise()) * Math.exp(-tt / 0.0012) * 0.5;
    const v = s * vel * 0.5;
    put(STEMS.ui, i0 + n, v * gl, v * gr);
  }
}

/** Directional sweep: filtered noise travelling in frequency and across the stereo field. */
function sweep(f0, f1, { from = 5000, to = 600, vel = 0.6, panFrom = -0.6, panTo = 0.6, q = 1.3, shape = "arc", rev = 0.1, stem = STEMS.ui } = {}) {
  const t0 = fr(f0), t1 = fr(f1);
  const i0 = idx(t0), len = Math.round((t1 - t0) * SR);
  const bp = new Biquad();
  for (let n = 0; n < len; n++) {
    const p = n / len;
    if (n % 32 === 0) bp.set("bp", from * Math.pow(to / from, p), q);
    const env = shape === "arc" ? Math.sin(Math.PI * p) ** 1.5 : shape === "rise" ? p ** 2.2 : (1 - p) ** 1.5;
    const [gl, gr] = pan(panFrom + (panTo - panFrom) * p);
    const v = bp.run(noise()) * env * vel;
    put(stem, i0 + n, v * gl, v * gr);
    sendTo(REV, i0 + n, v * gl, v * gr, rev);
  }
}

function whip(f, vel = 0.6, dir = 1) {
  sweep(f - 6, f + 6, { from: 7000, to: 700, vel, panFrom: -0.5 * dir, panTo: 0.5 * dir, q: 1.6, shape: "decay" });
  const i0 = idx(fr(f + 1)), len = Math.round(0.12 * SR);
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const v = Math.sin(2 * Math.PI * (70 + 40 * Math.exp(-tt / 0.02)) * tt) * Math.exp(-tt / 0.05) * vel * 0.5;
    put(STEMS.ui, i0 + n, v, v);
  }
}

/** A soft low "thunk": a surface settling into place, the phone's thump. */
function thunk(f, vel = 0.5, o = {}) {
  const i0 = idx(fr(f)), len = Math.round((o.len ?? 0.14) * SR);
  const base = o.f ?? 110;
  for (let n = 0; n < len; n++) {
    const tt = n / SR;
    const v = Math.sin(2 * Math.PI * (base + 60 * Math.exp(-tt / 0.015)) * tt) * Math.exp(-tt / (o.decay ?? 0.045)) * vel * 0.55;
    put(o.stem ?? STEMS.ui, i0 + n, v, v);
  }
}

function riser(f0, f1, vel = 0.5) {
  const t0 = fr(f0), t1 = fr(f1);
  const i0 = idx(t0), len = Math.round((t1 - t0) * SR);
  const bp = new Biquad();
  let ph = 0;
  for (let n = 0; n < len; n++) {
    const p = n / len;
    if (n % 32 === 0) bp.set("bp", 350 * Math.pow(18, p), 1.1);
    ph += (2 * Math.PI * (110 * Math.pow(4, p))) / SR;
    const env = p ** 2.3;
    const v = (bp.run(noise()) * 0.9 + Math.sin(ph) * 0.12) * env * vel;
    put(STEMS.fx, i0 + n, v, v);
    sendTo(REV, i0 + n, v, v, 0.15);
  }
}

/** A short tonal rise: a sine gliding up a fifth plus air, landing on f1. */
function tonalRise(f0, f1, from, to, vel = 0.4) {
  const t0 = fr(f0), t1 = fr(f1);
  const i0 = idx(t0), len = Math.round((t1 - t0) * SR);
  const bp = new Biquad();
  let ph = 0, ph2 = 0;
  for (let n = 0; n < len; n++) {
    const p = n / len;
    const f = midi(from + (to - from) * p * p);
    ph += (2 * Math.PI * f) / SR;
    ph2 += (2 * Math.PI * f * 2.0) / SR;
    if (n % 32 === 0) bp.set("bp", 900 * Math.pow(5, p), 1.4);
    const env = p ** 1.7 * Math.min(1, (len - n) / (0.006 * SR));
    const v = (Math.sin(ph) * 0.55 + Math.sin(ph2) * 0.12 + bp.run(noise()) * 0.35) * env * vel;
    put(STEMS.fx, i0 + n, v, v * 0.97);
    sendTo(REV, i0 + n, v, v, 0.2);
    sendTo(DLY, i0 + n, v, v, 0.1);
  }
}

/** The breath before the first kick: rising, breathy, cut clean. */
function inhale(f0, f1, vel = 0.32) {
  const t0 = fr(f0), t1 = fr(f1);
  const i0 = idx(t0), len = Math.round((t1 - t0) * SR);
  const bp = new Biquad(), bp2 = new Biquad();
  for (let n = 0; n < len; n++) {
    const p = n / len;
    if (n % 32 === 0) { bp.set("bp", 520 * Math.pow(4.2, p), 1.6); bp2.set("bp", 1400 * Math.pow(3, p), 2.4); }
    const env = p ** 1.8 * Math.min(1, (len - n) / (0.003 * SR));
    const x = noise();
    const v = (bp.run(x) * 0.8 + bp2.run(x) * 0.5) * env * vel;
    put(STEMS.fx, i0 + n, v * 0.9, v);
  }
}

/* ============================================================ the cue ===== */

const CH = {
  Dm: [50, 57, 62, 65], Bb: [46, 53, 58, 62, 65], F: [41, 48, 53, 57, 60], C: [48, 55, 60, 64, 67],
  Gm: [43, 50, 55, 58, 62], A: [45, 52, 57, 61, 64], D: [38, 45, 50, 54, 57, 64], BbM7: [46, 53, 57, 62, 65],
};
const ARP = { Dm: [62, 65, 69, 74], Bb: [58, 62, 65, 70], F: [57, 60, 65, 69], C: [60, 64, 67, 72], Gm: [55, 58, 62, 67], A: [57, 61, 64, 69], BbM7: [57, 62, 65, 69] };
const ROOT = { Dm: 38, Bb: 34, F: 41, C: 36, Gm: 31, A: 33, BbM7: 34, D: 38 };
/* One chord a bar (bar b = frames 96·b … 96·b + 95). */
const BARS = {
  1: "Dm", 2: "Dm",
  3: "Dm", 4: "Bb", 5: "F", 6: "C", 7: "Dm", // workspace and Ask
  8: "Gm", 9: "Bb", 10: "Dm", 11: "C", 12: "Gm", 13: "A", // research and markets
  14: "Bb", 15: "F", 16: "Dm", 17: "A", // capital
  18: "Dm", 19: "Dm", 20: "Bb", 21: "C", 22: "Dm", 23: "A", // strategy and trading
  24: "Gm", 25: "Gm", 26: "Bb", 27: "A", 28: "Dm", 29: "A", // funds and agents
  30: "Dm", 31: "Bb", 32: "F", 33: "C", 34: "A", // forecasts, competition, reach
  35: "BbM7", 36: "F", 37: "C", 38: "Dm", 39: "Bb", 40: "C", 41: "A", // the Seeker
};
const ACC = [1, 0.42, 0.68, 0.42];
const hats16 = (bar, vel, from = 0, to = 16, o = {}) => {
  for (let s = from; s < to; s++) hat(at(bar, s), vel * ACC[s % 4] * (0.92 + 0.16 * rnd()), o);
};
const LOWCUT = fr(CUE.reach.lowCut);
const REVEAL = fr(CUE.mobile.reveal);
const inRest = (t) => t >= LOWCUT && t < REVEAL;

/** A dry, close transient: the cold open's cuts and the per-edit ticks. */
function dryHit(f, vel = 1, pitch = 1) {
  kick(fr(f), 0.75 * vel, { f0: 200 * pitch, f1: 60, ad: 0.07, len: 0.18, drive: 2.6, click: 1.6, duck: 0.15 });
  metal(fr(f), 0.55 * vel, { f: 3100 * pitch, pan: 0, decay: 0.012 });
  click(f, 0.8 * vel, { pitch: 0.9 * pitch });
}

/* ---- bars 0–2 · the cold open: four products, four actions, the terminal ---- */
CUE.cold.forEach((f, i) => dryHit(f, 1.05 - i * 0.05, 1 + i * 0.06));
noiseBurst(0, 0.08, 0.35, 7000, STEMS.drums, 0);
pulse(fr(12), 0.22); pulse(fr(36), 0.24); pulse(fr(60), 0.26);
sweep(CUE.openWorkspace - 6, CUE.title - 2, { from: 600, to: 5600, vel: 0.26, panFrom: 0, panTo: 0, q: 1.0, shape: "rise", rev: 0.2 });
riser(CUE.openWorkspace, CUE.title, 0.22);
kick(fr(CUE.title), 1.15, { f0: 170, f1: 44, ad: 0.32, len: 0.7, drive: 2.1, duck: 0.85 });
subDrop(fr(CUE.title), 0.6, { f0: 74, f1: 36.7, decay: 0.5, len: 1.2 });
noiseBurst(fr(CUE.title), 0.6, 0.18, 3200, STEMS.fx, 0.45);
pad(fr(CUE.title), at(3) - 0.02, CH.Dm, 0.12, 1300, { att: 0.3, rel: 0.3 });
bassNote(fr(CUE.title), 0.9, 38, 0.55, { cut: 200, peak: 400, grit: 0.2 });
for (const s of [8, 12]) kick(at(2, s), 0.7, { duck: 0.5 });
for (let s = 0; s < 16; s += 2) hat(at(2, s), 0.3, { decay: 0.016 });
pluck(at(2, 8), STEP * 1.6, 74, 0.38, 1700, -0.2); // the motif, introduced
pluck(at(2, 12), STEP * 1.6, 81, 0.34, 1700, 0.2);

/* ---- bars 3–41 · one programme a bar ---- */
function barProgramme(bar) {
  const ch = BARS[bar];
  const rootN = ROOT[ch];
  const t0 = at(bar), t1 = at(bar + 1);
  const K = (s, v = 1, o) => { const t = at(bar, s); if (!inRest(t)) kick(t, v, o); };
  const Sn = (s, v = 1, o) => { const t = at(bar, s); if (!inRest(t)) snare(t, v, o); };
  const B = (s, len, note = rootN, v = 1, o) => { const t = at(bar, s); if (t >= LOWCUT && t < REVEAL) return; bassNote(t, len * STEP * 0.92, note, v, o); };
  const H = (s, v, o) => { const t = at(bar, s); if (!inRest(t)) hat(t, v, o); };
  const P = (s, len, note, v, cut, p) => { const t = at(bar, s); if (!inRest(t)) pluck(t, len, note, v, cut, p); };
  const sec = bar <= 7 ? "ask" : bar <= 13 ? "research" : bar <= 17 ? "capital" : bar <= 23 ? "strategy" : bar <= 29 ? "agents" : bar <= 34 ? "reach" : "mobile";
  const tones = ARP[ch];

  if (sec === "ask") {
    // the breakbeat; thinner on the sourced line (bar 5 from the punch-in)
    const thin = at(bar, 0) >= fr(CUE.ask.punch) && at(bar, 0) < fr(CUE.ask.hero);
    pad(t0, t1 - 0.02, CH[ch], 0.1, 1400, { att: 0.08, rel: 0.25 });
    for (const s of thin ? [0, 10] : [0, 7, 10]) K(s, s === 0 ? 0.95 : 0.7);
    if (!thin) { Sn(4, 0.7); Sn(12, 0.78); }
    for (let s = 0; s < 16; s += 2) H(s, thin ? 0.18 : s % 4 === 2 ? 0.42 : 0.28, { decay: 0.018 });
    for (const [s, n, v] of [[0, rootN, 0.9], [7, rootN, 0.6], [10, rootN + 12, 0.55]]) B(s, 2.5, n, v, { cut: 260, peak: 760, grit: 0.4 });
    if (bar >= 6) for (const s of [0, 6, 12]) P(s, STEP * 1.4, tones[s / 6 | 0], 0.3, 1500, s % 12 ? 0.3 : -0.3);
  } else if (sec === "research") {
    // a new drum layer: shakers and sixteenth hats; one phrase for the inserts
    pad(t0, t1 - 0.02, CH[ch], 0.1, 1700, { att: 0.06, rel: 0.25 });
    for (const s of [0, 6, 10]) K(s, s === 0 ? 1 : 0.75);
    Sn(4, 0.75); Sn(12, 0.82);
    hats16(bar, 0.42);
    for (let s = 1; s < 16; s += 2) shaker(at(bar, s), 0.32, s % 4 === 1 ? -0.4 : 0.4);
    const pat = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0];
    for (let s = 0; s < 16; s++) if (pat[s]) B(s, 2, s === 6 || s === 14 ? rootN + 12 : rootN, s % 8 === 0 ? 1 : 0.75, { peak: 1150 });
    const order = [0, 1, 2, 3, 2, 1, 2, 0, 1, 2, 3, 2, 1, 3, 2, 1];
    for (let s = 0; s < 16; s += 2) P(s, STEP * 0.8, tones[order[s]], 0.34, 1700, s % 4 ? 0.35 : -0.35);
  } else if (sec === "capital") {
    // bass and one precise tick per edit (the ticks are sync points below)
    pad(t0, t1 - 0.02, CH[ch], 0.085, 1100, { att: 0.2, rel: 0.4, rev: 0.45 });
    B(0, 7, rootN, 0.85, { cut: 220, peak: 600, grit: 0.3 });
    B(8, 7, rootN + (bar % 2 ? 12 : 7), 0.6, { cut: 220, peak: 600, grit: 0.3 });
    K(0, 0.55, { f0: 110, f1: 42, ad: 0.3, click: 0.3, duck: 0.5 });
  } else if (sec === "strategy") {
    // the hardest sustained rhythm of the web act
    pad(t0, t1 - 0.02, CH[ch], 0.1, 1900, { att: 0.05, rel: 0.25 });
    for (const s of [0, 4, 8, 12]) K(s, 1);
    K(14, 0.6); if (bar % 2) K(7, 0.5);
    Sn(4, 0.9); Sn(12, 0.95); Sn(15, 0.25, { tail: 0.04 });
    clap(at(bar, 12), 0.5);
    hats16(bar, 0.55);
    for (const s of [2, 6, 10, 14]) H(s, 0.3, { open: true, pan: -0.2 });
    for (let s = 0; s < 16; s++) B(s, 0.9, s % 4 === 2 ? rootN + 12 : rootN, s % 4 === 0 ? 1 : 0.72, { peak: 1400, cutDecay: 0.05 });
    const order = [0, 2, 1, 3, 2, 0, 3, 1, 0, 2, 3, 1, 2, 3, 1, 0];
    for (let s = 0; s < 16; s++) if ([1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1][s]) P(s, STEP * 0.8, tones[order[s]], 0.42 + 0.2 * (s % 4 === 0 ? 1 : 0), 2000, s % 2 ? 0.35 : -0.35);
  } else if (sec === "agents") {
    // a metallic texture: FM strikes on the sixteenths, the groove underneath
    pad(t0, t1 - 0.02, CH[ch], 0.1, 1500, { att: 0.08, rel: 0.25 });
    for (const s of [0, 6, 10]) K(s, s === 0 ? 1 : 0.78);
    Sn(4, 0.8); Sn(12, 0.86);
    for (let s = 0; s < 16; s++) metal(at(bar, s), (s % 4 === 0 ? 0.42 : 0.24) * (0.9 + 0.2 * rnd()), { f: [2350, 2650, 3100, 2850][s % 4], pan: s % 2 ? 0.4 : -0.4, decay: 0.014 });
    hats16(bar, 0.3);
    const pat = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 0];
    for (let s = 0; s < 16; s++) if (pat[s]) B(s, 1.6, s === 6 || s === 13 ? rootN + 12 : rootN, s % 8 === 0 ? 1 : 0.75, { peak: 1250 });
  } else if (sec === "reach") {
    // the fastest feature sequence; the low end leaves for the last half beat (lowCut)
    pad(t0, t1 - 0.02, CH[ch], 0.11, 2100, { att: 0.05, rel: 0.2, open: bar === 34 ? 0.8 : 0 });
    for (const s of [0, 4, 8, 12]) K(s, 1);
    K(14, 0.55); K(10, 0.45);
    Sn(4, 0.9); Sn(12, 0.95);
    hats16(bar, 0.6);
    for (let s = 0; s < 16; s++) shaker(at(bar, s), 0.3 * ACC[s % 4] + 0.08, s % 2 ? 0.4 : -0.4);
    for (let s = 0; s < 16; s++) B(s, 0.85, s % 4 === 2 ? rootN + 12 : rootN, s % 4 === 0 ? 1 : 0.72, { peak: 1500, cutDecay: 0.05 });
    for (let s = 0; s < 16; s++) P(s, STEP * 0.7, tones[[0, 2, 1, 3][s % 4]], 0.38 + 0.18 * (s % 4 === 0 ? 1 : 0), 2300, s % 2 ? 0.35 : -0.35);
    if (bar === 34) { let tt = at(34, 8), gap = STEP; while (tt < LOWCUT - 0.01) { snare(tt, 0.3 + 0.5 * ((tt - at(34, 8)) / (LOWCUT - at(34, 8))), { tail: 0.04, rev: 0.08 }); tt += gap; gap = Math.max(STEP / 2, gap * 0.8); } }
  } else if (sec === "mobile") {
    // the Seeker: a lifted melody; the beat opens up over the listing (from bar 40)
    const open = at(bar, 0) >= fr(CUE.mobile.store);
    pad(t0, t1 - 0.02, CH[ch], open ? 0.14 : 0.12, open ? 2400 : 2000, { att: 0.05, rel: 0.4, rev: 0.45 });
    for (const s of open ? [0, 8] : [0, 4, 8, 12]) K(s, open ? 0.8 : 0.95);
    if (!open) { Sn(4, 0.8); Sn(12, 0.86); hats16(bar, 0.45); }
    else for (let s = 2; s < 16; s += 4) H(s, 0.32, { open: true, pan: 0.2 });
    for (const s of open ? [0, 8] : [0, 3, 6, 8, 11, 14]) B(s, open ? 7 : 2, s === 6 || s === 14 ? rootN + 12 : rootN, 0.9, { peak: 1100 });
    const lift = [74, 77, 81, 86];
    const order = [0, 1, 2, 3, 2, 1, 2, 0, 1, 2, 3, 2, 1, 2, 3, 1];
    for (let s = 0; s < 16; s += open ? 2 : 1) P(s, STEP * (open ? 1.6 : 0.8), (bar % 2 ? lift : tones.map((n) => n + 12))[order[s]], (open ? 0.36 : 0.32) + 0.18 * (s % 4 === 0 ? 1 : 0), 2600, s % 2 ? 0.4 : -0.4);
  }
}
for (let bar = 3; bar <= 41; bar++) barProgramme(bar);

/* ---- sync points ---- */
// Ask: the layout jump, keys, the send, the first words, the source and its panel
whip(CUE.ask.layout, 0.45, 1); thunk(CUE.ask.layout + 2, 0.38);
for (const f of [CUE.ask.chart, CUE.ask.watchlist, CUE.ask.signals]) tick(f, 0.42, 1.25, 0.15);
{ let f = CUE.ask.send - 22, n = 0; while (f < CUE.ask.send - 3) { key(f, 0.26 + 0.08 * rnd(), (n % 3 - 1) * 0.15); f += 3 * (rnd() < 0.7 ? 1 : 2); n++; } }
tick(CUE.ask.send, 0.7, 1.5, 0.1);
tick(CUE.ask.firstWords, 0.32, 1.32, 0.15);
sweep(CUE.ask.punch - 8, CUE.ask.punch + 10, { from: 3600, to: 900, vel: 0.18, panFrom: -0.3, panTo: 0.3, shape: "arc" });
bell(fr(CUE.ask.punch + 12), 81, 0.45, { pan: 0.1, decay: 1.2, rev: 0.34 }); // the source in focus
// punctuation 1: the source chip into its panel
kick(fr(CUE.ask.hero), 1.0, { f0: 150, f1: 44, ad: 0.3, len: 0.6, duck: 0.6 });
bell(fr(CUE.ask.hero), 86, 0.42, { pan: -0.1, decay: 1.0, rev: 0.3 });
sweep(CUE.ask.hero - 10, CUE.ask.hero + 6, { from: 900, to: 5200, vel: 0.2, panFrom: 0.4, panTo: -0.2, shape: "rise" });
tick(CUE.ask.voice, 0.45, 1.1, -0.2); tap(CUE.ask.attach, 0.5, 1.05, 0.2);

// Research: cuts on the phrase, the report's scorecard, the source snap (punctuation 2)
for (const f of [CUE.research.report, CUE.research.markets]) { whip(f, 0.45, f === CUE.research.report ? 1 : -1); thunk(f + 2, 0.34); }
for (const f of [CUE.research.scorecard, CUE.research.sentiment, CUE.research.arbitrage, CUE.research.insider, CUE.research.scout, CUE.research.stocks, CUE.research.paired, CUE.research.cluster]) tick(f, 0.4, 1.2 + (f % 5) * 0.03, (f % 3 - 1) * 0.3);
sweep(CUE.research.hero - 8, CUE.research.hero + 8, { from: 5200, to: 1100, vel: 0.26, panFrom: 0.6, panTo: -0.6, shape: "arc" });
click(CUE.research.evidence, 1.0, { pitch: 1.25 }); // the source snap
bell(fr(CUE.research.evidence), 79, 0.5, { pan: 0.15, decay: 1.1, rev: 0.32 });
kick(fr(CUE.research.evidence), 0.95, { f0: 160, f1: 46, ad: 0.25, duck: 0.6 });
noiseBurst(fr(CUE.research.evidence), 0.25, 0.15, 6000, STEMS.fx, 0.25);

// Capital: one precise tick per edit; a low impact as the full ledger appears (punctuation 3)
for (const f of [CUE.capital.holdings, CUE.capital.venues, CUE.capital.activity, CUE.capital.ci, CUE.capital.invest, CUE.capital.swap, CUE.capital.hero]) tick(f, 0.5, 1.3, 0);
kick(fr(CUE.capital.ledger), 1.2, { f0: 120, f1: 36, ad: 0.5, len: 1.0, drive: 1.8, duck: 0.8 });
subDrop(fr(CUE.capital.ledger), 0.95, { f0: 70, f1: 34, glide: 0.35, decay: 0.9, len: 1.6 });
noiseBurst(fr(CUE.capital.ledger), 0.7, 0.16, 2600, STEMS.fx, 0.5);

// Strategy: the rule, the run, Paper; punctuation 4 on the trace
for (const f of [CUE.strategy.rule, CUE.strategy.run]) { kick(fr(f), 1.05, { f0: 165, f1: 46, ad: 0.25, duck: 0.6 }); noiseBurst(fr(f), 0.25, 0.14, 5000, STEMS.fx, 0.25); }
tonalRise(CUE.strategy.run - 30, CUE.strategy.run, 57, 69, 0.3);
whip(CUE.strategy.paper, 0.45, 1);
click(CUE.strategy.paperClick, 1.0, { pitch: 0.8 }); thunk(CUE.strategy.paperClick + 1, 0.34, { f: 160 });
whip(CUE.strategy.ticket, 0.4, -1); tick(CUE.strategy.ticket + 18, 0.4, 1.25, 0.2);
kick(fr(CUE.strategy.hero), 1.1, { f0: 150, f1: 42, ad: 0.32, len: 0.6, duck: 0.6 });
bell(fr(CUE.strategy.hero), 74, 0.45, { pan: 0, decay: 1.0, rev: 0.3 });
sweep(CUE.strategy.hero, CUE.strategy.hero + 40, { from: 1200, to: 6000, vel: 0.18, panFrom: -0.6, panTo: 0.6, shape: "arc" }); // the trace travelling
for (const f of [CUE.strategy.automation, CUE.strategy.copy]) { whip(f, 0.42, f === CUE.strategy.copy ? -1 : 1); thunk(f + 2, 0.32); }

// Funds and agents: cuts; the three-hit fill on Mandate, Limit, Review (punctuation 5)
for (const f of [CUE.agents.charter, CUE.agents.limits, CUE.agents.key, CUE.agents.rails, CUE.agents.mandate, CUE.agents.review]) { tick(f, 0.42, 1.2, 0.2); thunk(f + 2, 0.3); }
CUE.agents.heroBeats.forEach((f, i) => {
  snare(fr(f), 0.95, { tail: 0.09, rev: 0.16 });
  metal(fr(f), 0.9, { f: [2650, 3100, 3500][i], pan: [-0.4, 0, 0.4][i], decay: 0.03 });
  kick(fr(f), 0.9, { f0: 170, f1: 48, ad: 0.18, duck: 0.4 });
  bell(fr(f), [74, 77, 81][i], 0.36, { pan: [-0.4, 0, 0.4][i], decay: 0.8, rev: 0.25 });
});

// Reach: fast cuts, then the rest before the handset (lowCut → reveal)
for (const f of [CUE.reach.desk, CUE.reach.calls, CUE.reach.puzzle, CUE.reach.league, CUE.reach.zh, CUE.reach.telegram, CUE.reach.referrals, CUE.reach.events]) tick(f, 0.42, 1.18 + (f % 7) * 0.03, (f % 3 - 1) * 0.35);
kick(fr(CUE.reach.impact), 1.15, { f0: 160, f1: 42, ad: 0.4, len: 0.7, duck: 0.7 });
noiseBurst(fr(CUE.reach.impact), 0.5, 0.2, 4200, STEMS.fx, 0.4);
riser(CUE.reach.impact + 24, CUE.reach.lowCut, 0.28);
sweep(CUE.reach.edge, CUE.reach.lowCut + 4, { from: 300, to: 6400, vel: 0.24, panFrom: -0.5, panTo: 0.5, shape: "rise", rev: 0.2 }); // the panel edge turning
function muteFrom(st, f0, f1, fade = 0.004) {
  const a = idx(fr(f0)), b = idx(fr(f1)), F = Math.round(fade * SR);
  for (let i = a; i < b && i < N; i++) {
    const g = i < a + F ? 1 - (i - a) / F : i > b - F ? 1 - (b - i) / F : 0;
    st[0][i] *= g; st[1][i] *= g;
  }
}
for (const st of [STEMS.drums, STEMS.bass, STEMS.synth, STEMS.fx, REV_A, DLY_A]) muteFrom(st, CUE.reach.lowCut, CUE.mobile.reveal);
REV = REV_B;
DLY = DLY_B;

// The handset: the biggest transient of the film, its own sound, tactile taps, the listing
kick(REVEAL, 1.4, { f0: 140, f1: 36, ad: 0.65, len: 1.2, drive: 2.1, duck: 0.6 });
subDrop(REVEAL, 1.05, { f0: 82, f1: 36.7, glide: 0.4, decay: 1.4, len: 2.6 });
noiseBurst(REVEAL, 1.2, 0.26, 3600, STEMS.fx, 0.6);
bell(REVEAL, 86, 0.75, { pan: 0, decay: 1.6, rev: 0.4 });
sweep(CUE.mobile.reveal - 2, CUE.mobile.reveal + 40, { from: 7000, to: 500, vel: 0.3, panFrom: 0.6, panTo: -0.4, q: 1.1, shape: "decay", rev: 0.3 });
thunk(CUE.mobile.reveal + 3, 1.0, { f: 82, decay: 0.07, len: 0.22, stem: STEMS.fx }); // the hardware
for (const f of [CUE.mobile.chart, CUE.mobile.ask, CUE.mobile.account, CUE.mobile.research, CUE.mobile.wallet, CUE.mobile.alert, CUE.mobile.inbox, CUE.mobile.store]) { tap(f, 0.75, 1.0 + (f % 4) * 0.04, (f % 3 - 1) * 0.2); }
bell(fr(CUE.mobile.store), 81, 0.5, { pan: 0.1, decay: 1.4, rev: 0.4 });

/* ---- bars 42–44 · the close: the Elyra signature and D major ---- */
const E = fr(CUE.close);
kick(E, 1.2, { f0: 135, f1: 38, ad: 0.6, len: 1.0, drive: 2.0, duck: 0.6 });
subDrop(E, 0.9, { f0: 74, f1: 36.7, glide: 0.4, decay: 1.5, len: 3.0 });
noiseBurst(E, 1.3, 0.2, 3200, STEMS.fx, 0.6);
pad(E, fr(4280), CH.D, 0.2, 1900, { att: 0.02, rel: 0.7, rev: 0.45 });
pad(E, fr(4280), [66, 69, 76], 0.06, 3200, { att: 0.25, rel: 0.7, rev: 0.6 });
bell(E, 74, 0.95, { pan: -0.12, decay: 1.8, rev: 0.38 }); // D5
bell(fr(CUE.close + 24), 81, 0.8, { pan: 0.18, decay: 2.0, rev: 0.42 }); // A5: the signature
bassNote(E, 16 * STEP, 38, 0.55, { cut: 180, peak: 400, grit: 0.15, decay: 0.8 });
for (let s = 2; s < 32; s += 4) hat(at(42, s), 0.26 * (1 - s / 40), { decay: 0.02 });

/* ============================================================ voice ===== */

/** Decodes one voice clip (or a slice of it) to 48 kHz mono float. */
function decode(file, from = 0, to = null) {
  const trim = to === null ? `atrim=start=${from}` : `atrim=start=${from}:end=${to}`;
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", path.join(VO_DIR, file), "-af", `${trim},asetpts=PTS-STARTPTS`, "-ac", "1", "-ar", String(SR), "-f", "f32le", "-"], { maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`decode ${file}: ${r.stderr}`);
  const b = r.stdout;
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
}

/** Integrated loudness of a mono buffer, by ffmpeg's EBU R128 meter. */
function lufs(mono) {
  const tmp = path.join(STEM_DIR, "_vo.wav");
  writeWav(tmp, [mono, mono], fs);
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", tmp, "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8" });
  fs.unlinkSync(tmp);
  const tail = r.stderr.slice(r.stderr.lastIndexOf("Summary"));
  return Number(/I:\s+(-?[\d.]+) LUFS/.exec(tail)?.[1]);
}

/** Voice chain: high-pass, presence, a gentle compressor, edges faded, level matched. */
function prepareVoice(x) {
  const hp = new Biquad().set("hp", 85, 0.7);
  const lo = new Biquad().set("peak", 240, 1.0, -1.5);
  const pr = new Biquad().set("peak", 3200, 0.9, 2.0);
  const y = new Float32Array(x.length);
  let env = 0;
  const ga = Math.exp(-1 / (0.005 * SR)), gr = Math.exp(-1 / (0.09 * SR));
  for (let i = 0; i < x.length; i++) {
    let s = pr.run(lo.run(hp.run(x[i])));
    const a = Math.abs(s);
    env = a > env ? ga * env + (1 - ga) * a : gr * env + (1 - gr) * a;
    const lev = 20 * Math.log10(env + 1e-9);
    const over = lev - -20;
    const red = over > 0 ? over * (1 - 1 / 2.6) : 0;
    y[i] = s * db(-red);
  }
  const F = Math.round(0.006 * SR);
  for (let i = 0; i < F && i < y.length; i++) { y[i] *= i / F; y[y.length - 1 - i] *= i / F; }
  const g = db(-16 - lufs(y));
  for (let i = 0; i < y.length; i++) y[i] *= g;
  return y;
}

const VO_ALL = stereo(N), VO_PRE = stereo(N);
const voLog = [];
for (const [id, v] of Object.entries(CUE.vo)) {
  const y = prepareVoice(decode(v.file, v.from ?? 0, v.to ?? null));
  const i0 = idx(fr(v.at));
  for (let n = 0; n < y.length; n++) {
    const i = i0 + n;
    if (i >= N) break;
    VO_ALL[0][i] += y[n]; VO_ALL[1][i] += y[n];
    if (!v.liveOnly) { VO_PRE[0][i] += y[n]; VO_PRE[1][i] += y[n]; }
  }
  voLog.push({ id, file: v.file, slice: [v.from ?? 0, v.to ?? null], at: v.at, seconds: +(v.at / FPS).toFixed(3), lengthS: +(y.length / SR).toFixed(3) });
}

/** How much the voice is speaking, 0…1, eased in (60 ms, 80 ms ahead) and out (350 ms). */
function voiceActivity(vo) {
  const env = new Float32Array(N);
  const W = Math.round(0.01 * SR);
  let acc = 0;
  for (let i = 0; i < N; i++) {
    acc += Math.abs(vo[0][i]);
    if (i >= W) acc -= Math.abs(vo[0][i - W]);
    env[i] = acc / W;
  }
  const a = new Float32Array(N);
  const att = Math.exp(-1 / (0.06 * SR)), rel = Math.exp(-1 / (0.35 * SR));
  // look ahead 80 ms so the music is already down when a word starts
  const LA = Math.round(0.08 * SR);
  let cur = 0;
  for (let i = 0; i < N; i++) {
    const ahead = env[Math.min(N - 1, i + LA)];
    const target = ahead > 0.004 || env[i] > 0.004 ? 1 : 0;
    cur = target > cur ? att * cur + (1 - att) * target : rel * cur + (1 - rel) * target;
    a[i] = cur;
  }
  return a;
}
/* Per stem, in dB at full voice: the pads and arpeggio mask speech most, the
   bass least (so the groove keeps its weight under a line). */
const DUCK_DB = { drums: -13, bass: -8, synth: -15, fx: -14, ui: -6 };

/* ============================================================ mixdown ===== */

// sidechain: bass fully, pads and arpeggio lightly
for (let i = 0; i < N; i++) {
  const d = duck[i];
  STEMS.bass[0][i] *= d; STEMS.bass[1][i] *= d;
  const m = 1 - (1 - d) * 0.4;
  STEMS.synth[0][i] *= m; STEMS.synth[1][i] *= m;
}

// the cold open is narrow; the image opens on the full terminal (the title)
const wide = (i) => Math.min(1, Math.max(0, (i - idx(fr(CUE.title - 4))) / idx(fr(8))));
for (const st of [STEMS.drums, STEMS.synth]) {
  for (let i = 0; i < idx(fr(CUE.title + 6)); i++) {
    const w = 0.15 + 0.85 * wide(i);
    const mid = (st[0][i] + st[1][i]) / 2, side = (st[0][i] - st[1][i]) / 2;
    st[0][i] = mid + side * w; st[1][i] = mid - side * w;
  }
}

// returns: the web act's pair stops in the rest before the handset, the phone's starts clean
const returns = (rev, dly) => [pingpong(dly[0], dly[1], { time: STEP * 3, feedback: 0.36, tone: 3000 }), freeverb(rev[0], rev[1], { room: 0.86, damp: 0.35 })];
const [[dlA, drA], [rlA, rrA]] = returns(REV_A, DLY_A);
const [[dlB, drB], [rlB, rrB]] = returns(REV_B, DLY_B);
const cutA = idx(fr(CUE.reach.lowCut));
const fadeA = (i) => (i < cutA ? 1 : Math.max(0, 1 - (i - cutA) / Math.round(0.004 * SR)));
const hpR = [new Biquad().set("hp", 220, 0.7), new Biquad().set("hp", 220, 0.7)];
for (let i = 0; i < N; i++) {
  const fa = fadeA(i);
  STEMS.synth[0][i] += (dlA[i] * fa + dlB[i]) * 0.55 + hpR[0].run(rlA[i] * fa + rlB[i]) * 0.9;
  STEMS.synth[1][i] += (drA[i] * fa + drB[i]) * 0.55 + hpR[1].run(rrA[i] * fa + rrB[i]) * 0.9;
}

// stem levels
const LEVEL = { drums: db(-3), bass: db(-6.5), synth: db(-1.5), fx: db(-3), ui: db(-5) };
for (const [k, st] of Object.entries(STEMS)) for (const ch of st) for (let i = 0; i < N; i++) ch[i] *= LEVEL[k];
const VO_LEVEL = db(6.0);

// natural ending: a gentle fade over the last 0.3 s so nothing is truncated
for (const st of [...Object.values(STEMS), VO_ALL, VO_PRE]) {
  const a = N - Math.round(0.3 * SR);
  for (let i = a; i < N; i++) { const g = Math.cos(((i - a) / (N - a)) * Math.PI / 2) ** 2; st[0][i] *= g; st[1][i] *= g; }
}

/** Music stems ducked under a voice track, each by its own depth (DUCK_DB). */
function ducked(vo) {
  const a = voiceActivity(vo);
  const out = {};
  for (const [k, st] of Object.entries(STEMS)) {
    out[k] = [new Float32Array(N), new Float32Array(N)];
    for (let i = 0; i < N; i++) {
      const gg = Math.pow(10, (DUCK_DB[k] * a[i]) / 20);
      out[k][0][i] = st[0][i] * gg; out[k][1][i] = st[1][i] * gg;
    }
  }
  return out;
}

function sum(pairs) {
  const L = new Float32Array(N), R = new Float32Array(N);
  for (const p of pairs) for (let i = 0; i < N; i++) { L[i] += p[0][i]; R[i] += p[1][i]; }
  return [L, R];
}
const scaledPair = (p, g) => [p[0].map((v) => v * g), p[1].map((v) => v * g)];

/* ---- master: tone, glue, loudness, true-peak ceiling ---- */
function master(mix, gainDb) {
  const L = Float32Array.from(mix[0]), R = Float32Array.from(mix[1]);
  const eq = [
    [new Biquad().set("hp", 28, 0.7), new Biquad().set("hp", 28, 0.7)],
    [new Biquad().set("lowshelf", 120, 0.7, -2), new Biquad().set("lowshelf", 120, 0.7, -2)],
    [new Biquad().set("peak", 300, 0.9, -1.5), new Biquad().set("peak", 300, 0.9, -1.5)],
    [new Biquad().set("peak", 2600, 0.8, 1.2), new Biquad().set("peak", 2600, 0.8, 1.2)],
    [new Biquad().set("highshelf", 8000, 0.7, 1.5), new Biquad().set("highshelf", 8000, 0.7, 1.5)],
    [new Biquad().set("lp", 18000, 0.7), new Biquad().set("lp", 18000, 0.7)],
  ];
  const g = db(gainDb);
  for (let i = 0; i < N; i++) {
    let l = L[i], r = R[i];
    for (const [a, b] of eq) { l = a.run(l); r = b.run(r); }
    L[i] = l * g; R[i] = r * g;
  }
  compress([L, R], { threshold: -12, ratio: 2.0, attack: 0.012, release: 0.16, knee: 6 });
  // the AAC encode overshoots on the sub impacts; the encode must stay at or under −1 dBTP
  limit([L, R], { ceilingDb: -4.2, lookahead: 0.0025, release: 0.09 });
  return [L, R];
}

function parse(text) {
  const tail = text.slice(text.lastIndexOf("Summary"));
  return {
    I: Number(/I:\s+(-?[\d.]+) LUFS/.exec(tail)?.[1]),
    TP: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(tail)?.[1]),
    LRA: Number(/LRA:\s+(-?[\d.]+) LU/.exec(tail)?.[1]),
  };
}
function measure(pair) {
  const tmp = path.join(STEM_DIR, "_measure.wav");
  writeWav(tmp, pair, fs);
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", tmp, "-af", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8" });
  fs.unlinkSync(tmp);
  return parse(r.stderr);
}

/** Masters one version to −14 LUFS integrated; returns the mix and its gain. */
function render(vo, label) {
  const d = ducked(vo);
  const premix = sum([d.drums, d.bass, d.synth, d.fx, d.ui, scaledPair(vo, VO_LEVEL)]);
  let gain = 0;
  let out = master(premix, gain);
  let m = measure(out);
  for (let iter = 0; iter < 5 && Math.abs(m.I + 14) > 0.1; iter++) {
    gain += -14 - m.I;
    out = master(premix, gain);
    m = measure(out);
  }
  console.log(`${label}: ${m.I.toFixed(1)} LUFS integrated, ${m.TP.toFixed(1)} dBTP, LRA ${m.LRA.toFixed(1)} LU (pre-gain ${gain.toFixed(1)} dB)`);
  return { out, gain, d, m };
}

const live = render(VO_ALL, "live mix");
writeWav(path.join(OUT_DIR, "investor-mix-live.wav"), live.out, fs);
const pre = render(VO_PRE, "pre-release mix");
writeWav(path.join(OUT_DIR, "investor-mix-prerelease.wav"), pre.out, fs);

// Stems at the live master's gain, ducked as in the mix, before glue and
// limiter, so they sum close to the master.
const g = db(live.gain);
writeWav(path.join(STEM_DIR, "stem-drums.wav"), scaledPair(live.d.drums, g), fs);
writeWav(path.join(STEM_DIR, "stem-bass.wav"), scaledPair(live.d.bass, g), fs);
writeWav(path.join(STEM_DIR, "stem-synth.wav"), scaledPair(live.d.synth, g), fs);
writeWav(path.join(STEM_DIR, "stem-fx.wav"), scaledPair(live.d.fx, g), fs);
writeWav(path.join(STEM_DIR, "stem-ui-foley.wav"), scaledPair(live.d.ui, g), fs);
writeWav(path.join(STEM_DIR, "stem-vo.wav"), scaledPair(VO_ALL, g * VO_LEVEL), fs);
// the score alone (undecked, no foley, no voice) and music-and-effects (no voice), mastered
const scoreOnly = master(sum([STEMS.drums, STEMS.bass, STEMS.synth, STEMS.fx]), live.gain);
writeWav(path.join(STEM_DIR, "music-only-master.wav"), scoreOnly, fs);
const me = master(sum([STEMS.drums, STEMS.bass, STEMS.synth, STEMS.fx, STEMS.ui]), live.gain);
writeWav(path.join(STEM_DIR, "music-and-effects-master.wav"), me, fs);
fs.writeFileSync(path.join(STEM_DIR, "vo-placement.json"), JSON.stringify(voLog, null, 2));
console.log("wrote public/audio/investor-mix-{live,prerelease}.wav and out/stems/*.wav");
