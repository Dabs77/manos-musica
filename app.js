// Manos musicales: theremín, piano de dedos y batería controlados con hand tracking.
import { HandLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
import { HandTracker, makeScreenMap, TIPS, BASES } from "./hands.js";
import { AudioEngine, INSTRUMENTS, DRUMS, RHYTHMS } from "./audio.js";
import { NOTE_NAMES, SCALES, noteName, degreeToMidi, triad, isMinor, hueOf } from "./music.js";
import { createChordMode } from "./chordmode.js";

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

const PRESS_DEG = 38; // flexión sobre la de reposo para "tocar" una tecla
const RELEASE_DEG = 20;
const PIANO_KEYS = ["a", "s", "d", "f", "g", "h", "j", "k", "l", "ñ"];

const $ = (s) => document.querySelector(s);
const canvas = $("#stage");
const ctx = canvas.getContext("2d");
const video = $("#video");

const saved = JSON.parse(localStorage.getItem("musica.settings") || "{}");
const S = Object.assign(
  {
    mode: "chords",
    key: 0,
    scale: "pentatonica",
    sound: { theremin: "theremin", piano: "epiano", chords: "guitar" },
    snap: true,
    chords: false,
    rhythm: "none",
    tempo: 96,
  },
  saved,
);
const save = () => localStorage.setItem("musica.settings", JSON.stringify(S));

let audio = null;
const tracker = new HandTracker();
const log = (window.__musicLog = []);
const logEvent = (e) => {
  log.push({ ...e, t: +(performance.now() / 1000).toFixed(2) });
  if (log.length > 800) log.shift();
};

// ---------------------------------------------------------------- Lienzo
let W = 0;
let H = 0;
let TOP = 70;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  TOP = $("#bar").getBoundingClientRect().bottom + 6;
  document.documentElement.style.setProperty("--top", `${TOP + 4}px`);
  layoutPads();
}

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const steps = () => SCALES[S.scale].steps;

// ---------------------------------------------------------------- Partículas
const particles = [];
const rings = [];
function burst(x, y, hue, n = 16, speed = 260) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = speed * (0.3 + Math.random() * 0.7);
    particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 1, decay: 0.9 + Math.random() * 0.9, hue, size: 2 + Math.random() * 4 });
  }
  rings.push({ x, y, r: 10, life: 1, hue });
}

function drawParticles(dt) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.exp(-2 * dt);
    p.vy = p.vy * Math.exp(-2 * dt) - 40 * dt;
    p.life -= p.decay * dt;
    ctx.fillStyle = `hsla(${p.hue}, 95%, 62%, ${Math.max(0, p.life)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.4 + p.life * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
  for (const r of rings) {
    r.r += 260 * dt;
    r.life -= 1.6 * dt;
    ctx.strokeStyle = `hsla(${r.hue}, 95%, 65%, ${Math.max(0, r.life)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  for (const arr of [particles, rings]) {
    for (let i = arr.length - 1; i >= 0; i--) if (arr[i].life <= 0) arr.splice(i, 1);
  }
}

// ---------------------------------------------------------------- 🎻 Theremín
const voices = new Map(); // id de mano → voz continua
const trails = new Map();

function thereminLanes() {
  const st = steps();
  const root = 48 + S.key;
  return Array.from({ length: st.length * 2 + 1 }, (_, i) => degreeToMidi(root, st, i));
}

function stopVoices() {
  for (const v of voices.values()) v.stop();
  voices.clear();
}

function updateTheremin(hands) {
  const lanes = thereminLanes();
  const N = lanes.length;
  const seen = new Set();
  for (const h of hands) {
    seen.add(h.id);
    let v = voices.get(h.id);
    if (!v) {
      v = audio.continuous(S.sound.theremin);
      voices.set(h.id, v);
    }
    const u = clamp((h.palm.x / W) * N - 0.5, 0, N - 1);
    const lane = Math.round(u);
    let midi = lanes[lane];
    if (!S.snap) {
      const i = Math.floor(u);
      midi = lanes[i] + (lanes[Math.min(i + 1, N - 1)] - lanes[i]) * (u - i);
    }
    const level = h.gesture === "fist" ? 0 : clamp(1 - (h.palm.y - TOP) / (H - TOP - 40), 0, 1) ** 1.2;
    v.set({ midi, level, vibrato: h.pinching ? 35 : 7, glide: S.snap ? 0.045 : 0.02 });
    const prev = h.theremin;
    h.theremin = { midi, level, lane };
    if (level > 0.05 && (!prev || prev.lane !== lane || prev.level <= 0.05)) {
      logEvent({ type: "theremin", midi: Math.round(midi), level: +level.toFixed(2) });
      burst(h.palm.x, h.palm.y, hueOf(midi), 8, 160);
    }
  }
  for (const [id, v] of voices) {
    if (!seen.has(id)) {
      v.stop();
      voices.delete(id);
      trails.delete(id);
    }
  }
}

function drawTheremin(hands) {
  const lanes = thereminLanes();
  const N = lanes.length;
  const lw = W / N;
  const active = new Map();
  for (const h of hands) if (h.theremin && h.theremin.level > 0.03) active.set(h.theremin.lane, Math.max(active.get(h.theremin.lane) ?? 0, h.theremin.level));
  for (let i = 0; i < N; i++) {
    const hue = hueOf(lanes[i]);
    const a = active.get(i) ?? 0;
    const g = ctx.createLinearGradient(0, TOP, 0, H);
    g.addColorStop(0, `hsla(${hue}, 85%, 55%, ${0.02 + a * 0.25})`);
    g.addColorStop(1, `hsla(${hue}, 85%, 55%, ${0.1 + a * 0.45})`);
    ctx.fillStyle = g;
    ctx.fillRect(i * lw + 1, TOP, lw - 2, H - TOP);
    const isRoot = (((lanes[i] - S.key) % 12) + 12) % 12 === 0;
    ctx.fillStyle = `hsla(${hue}, 90%, ${isRoot ? 80 : 70}%, ${0.55 + a * 0.45})`;
    ctx.font = `${isRoot ? 700 : 500} ${Math.min(16, lw * 0.32)}px system-ui`;
    ctx.textAlign = "center";
    ctx.fillText(noteName(lanes[i], false), i * lw + lw / 2, H - 62);
  }
  // guía de volumen
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = "12px system-ui";
  ctx.textAlign = "right";
  ctx.fillText("🔊 más fuerte ↑", W - 14, TOP + 18);
  ctx.fillText("🔈 más suave ↓", W - 14, H - 84);
  ctx.restore();

  for (const h of hands) {
    const th = h.theremin;
    if (!th) continue;
    const hue = hueOf(th.midi);
    let tr = trails.get(h.id);
    if (!tr) trails.set(h.id, (tr = []));
    tr.push({ x: h.palm.x, y: h.palm.y, l: th.level });
    if (tr.length > 28) tr.shift();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 1; i < tr.length; i++) {
      ctx.strokeStyle = `hsla(${hue}, 95%, 60%, ${(i / tr.length) * 0.7 * Math.max(0.15, tr[i].l)})`;
      ctx.lineWidth = 2 + (i / tr.length) * 10 * tr[i].l;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(tr[i - 1].x, tr[i - 1].y);
      ctx.lineTo(tr[i].x, tr[i].y);
      ctx.stroke();
    }
    const r = 18 + th.level * 46;
    const g = ctx.createRadialGradient(h.palm.x, h.palm.y, 0, h.palm.x, h.palm.y, r);
    g.addColorStop(0, `hsla(${hue}, 95%, 70%, ${0.25 + th.level * 0.6})`);
    g.addColorStop(1, `hsla(${hue}, 95%, 55%, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(h.palm.x, h.palm.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#fff";
    ctx.font = "700 22px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(th.level > 0.03 ? noteName(th.midi) : "🤫", h.palm.x, h.palm.y - r - 8);
  }
}

// ---------------------------------------------------------------- 🎹 Piano de dedos
const fingers = new Map(); // "mano:dedo" → estado
const keyNotes = new Map(); // tecla del teclado → notas sonando

function pianoMidi(slot) {
  const root = 60 + S.key;
  return S.chords ? triad(root - 12, steps(), slot) : [degreeToMidi(root, steps(), slot)];
}

function assignSlots(hands) {
  const sorted = [...hands].sort((a, b) => a.palm.x - b.palm.x);
  for (const h of hands) {
    const base = sorted.length >= 2 ? (h === sorted[0] ? 0 : 5) : h.palm.x < W / 2 ? 0 : 5;
    const order = [0, 1, 2, 3, 4].sort((a, b) => h.P[BASES[a]].x - h.P[BASES[b]].x);
    h.slots = [];
    order.forEach((f, rank) => (h.slots[f] = base + rank));
  }
}

function playSlot(slot, vel, x, y) {
  const notes = pianoMidi(slot);
  const handles = notes.map((m) => audio.noteOn(m, vel, S.sound.piano));
  burst(x, y, hueOf(notes[0]), 18, 280);
  logEvent({ type: "piano", slot, midi: notes[0], vel: +vel.toFixed(2) });
  return { notes, handles, slot };
}

function releaseFinger(st) {
  st.playing?.handles.forEach((hd) => hd.off());
  st.playing = null;
  st.pressed = false;
}

function updatePiano(hands, fresh) {
  assignSlots(hands);
  if (!fresh) return;
  const alive = new Set();
  for (const h of hands) {
    for (let f = 0; f < 5; f++) {
      const key = `${h.id}:${f}`;
      alive.add(key);
      const c = h.curls[f];
      let st = fingers.get(key);
      if (!st) fingers.set(key, (st = { base: c, prev: c, pressed: false }));
      if (!st.pressed) {
        // la "posición de reposo" sigue lentamente a la mano relajada
        st.base = c < st.base ? c : st.base + (c - st.base) * Math.min(1, h.dt * 0.5);
      }
      const d = c - st.base;
      if (!st.pressed && d > PRESS_DEG) {
        const speed = (c - st.prev) / h.dt; // grados por segundo
        const vel = clamp(0.45 + speed / 900, 0.4, 1);
        const tip = h.P[TIPS[f]];
        st.playing = playSlot(h.slots[f], vel, tip.x, tip.y);
        st.pressed = true;
      } else if (st.pressed && d < RELEASE_DEG) {
        releaseFinger(st);
      }
      st.prev = c;
    }
  }
  for (const [key, st] of fingers) {
    if (!alive.has(key)) {
      releaseFinger(st);
      fingers.delete(key);
    }
  }
}

function releaseAllFingers() {
  for (const st of fingers.values()) releaseFinger(st);
  fingers.clear();
  for (const n of keyNotes.values()) n.handles.forEach((h) => h.off());
  keyNotes.clear();
}

function keyboardRect() {
  const w = Math.min(W * 0.8, 900);
  return { x: (W - w) / 2, y: H - 132, w, h: 64, n: 10 };
}

function drawPiano(hands) {
  const kb = keyboardRect();
  const sw = kb.w / kb.n;
  const activeSlots = new Set();
  for (const st of fingers.values()) if (st.playing) activeSlots.add(st.playing.slot);
  for (const n of keyNotes.values()) activeSlots.add(n.slot);

  // dedos
  for (const h of hands) {
    for (let f = 0; f < 5; f++) {
      const tip = h.P[TIPS[f]];
      const st = fingers.get(`${h.id}:${f}`);
      const slot = st?.playing?.slot ?? h.slots?.[f] ?? 0;
      const midi = pianoMidi(slot)[0];
      const hue = hueOf(midi);
      const on = !!st?.playing;
      const prog = st ? clamp((h.curls[f] - st.base) / PRESS_DEG, 0, 1) : 0;
      ctx.save();
      if (on) {
        ctx.shadowColor = `hsl(${hue}, 95%, 60%)`;
        ctx.shadowBlur = 25;
        ctx.fillStyle = `hsla(${hue}, 95%, 60%, 0.9)`;
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 20, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = `hsla(${hue}, 90%, 65%, 0.85)`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 15, 0, Math.PI * 2);
        ctx.stroke();
        // cuánto falta para que suene
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 15, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = "#fff";
      ctx.font = `${on ? 700 : 600} 13px system-ui`;
      ctx.textAlign = "center";
      ctx.fillText(noteName(midi, false), tip.x, tip.y - 26);
    }
  }

  // teclado de referencia
  for (let i = 0; i < kb.n; i++) {
    const midi = pianoMidi(i)[0];
    const hue = hueOf(midi);
    const on = activeSlots.has(i);
    const x = kb.x + i * sw;
    ctx.fillStyle = on ? `hsla(${hue}, 90%, 58%, 0.95)` : `hsla(${hue}, 60%, 30%, 0.55)`;
    roundRect(x + 3, kb.y + (on ? 4 : 0), sw - 6, kb.h, 10);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "700 15px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(noteName(midi, false), x + sw / 2, kb.y + 28 + (on ? 4 : 0));
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = "11px system-ui";
    ctx.fillText(PIANO_KEYS[i].toUpperCase(), x + sw / 2, kb.y + 50 + (on ? 4 : 0));
  }
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = "12px system-ui";
  ctx.textAlign = "left";
  ctx.fillText("✋ mano izquierda", kb.x, kb.y - 8);
  ctx.textAlign = "right";
  ctx.fillText("mano derecha ✋", kb.x + kb.w, kb.y - 8);
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------- 🥁 Batería
const PAD_KEYS = { crash: "q", hho: "w", tomH: "e", clap: "r", hhc: "a", snare: "s", kick: "d", tomL: "f" };
const PAD_HUES = { crash: 50, hho: 180, tomH: 280, clap: 330, hhc: 160, snare: 20, kick: 0, tomL: 250 };
let pads = [];
function layoutPads() {
  const keys = Object.keys(DRUMS);
  const areaTop = TOP + 30;
  const areaH = H - areaTop - 70;
  const r = Math.min(W / 10.5, areaH / 4.9);
  pads = keys.map((k, i) => {
    const row = i < 4 ? 0 : 1;
    const col = i % 4;
    return {
      k,
      label: DRUMS[k],
      key: PAD_KEYS[k],
      hue: PAD_HUES[k],
      x: W * (0.17 + col * 0.22),
      y: areaTop + areaH * (row === 0 ? 0.25 : 0.77),
      r,
      flash: 0,
    };
  });
}

const sticks = new Map(); // id de mano → baqueta

function hitPad(p, vel, source = "mano") {
  audio.drum(p.k, vel);
  p.flash = 1;
  burst(p.x, p.y, p.hue, 20, 320);
  logEvent({ type: "drum", pad: p.k, vel: +vel.toFixed(2), source });
}

function updateDrums(hands, fresh) {
  if (!fresh) return;
  const alive = new Set();
  for (const h of hands) {
    alive.add(h.id);
    // la "baqueta" es la punta de los dedos índice y medio
    const pt = { x: (h.P[8].x + h.P[12].x) / 2, y: (h.P[8].y + h.P[12].y) / 2 };
    let s = sticks.get(h.id);
    if (!s) sticks.set(h.id, (s = { ...pt, vy: 0, down: false, peak: 0, last: {} }));
    const vy = (pt.y - s.y) / h.dt;
    // salto enorme = la mano reapareció en otro lado, no es un golpe
    const jump = Math.hypot(pt.x - s.x, pt.y - s.y) > h.size * 3;
    s.vy = jump ? 0 : s.vy * 0.35 + vy * 0.65;
    s.x = pt.x;
    s.y = pt.y;
    // Como una baqueta: el golpe suena donde la mano FRENA después de bajar,
    // así no suenan los tambores por los que solo pasa.
    if (s.vy > 260) {
      s.down = true;
      s.peak = Math.max(s.peak, s.vy);
    } else if (s.down && s.vy < s.peak * 0.35) {
      const p = pads.find((d) => Math.hypot(pt.x - d.x, pt.y - d.y) < d.r * 1.1);
      if (p && h.t - (s.last[p.k] ?? -1) > 0.08) {
        hitPad(p, clamp((s.peak - 200) / 1400, 0.3, 1));
        s.last[p.k] = h.t;
      }
      s.down = false;
      s.peak = 0;
    }
  }
  for (const id of sticks.keys()) if (!alive.has(id)) sticks.delete(id);
}

function drawDrums(dt) {
  for (const p of pads) {
    p.flash = Math.max(0, p.flash - dt * 4);
    const r = p.r * (1 + p.flash * 0.08);
    ctx.save();
    const g = ctx.createRadialGradient(p.x, p.y - r * 0.3, r * 0.1, p.x, p.y, r);
    g.addColorStop(0, `hsla(${p.hue}, 85%, ${55 + p.flash * 25}%, ${0.45 + p.flash * 0.5})`);
    g.addColorStop(1, `hsla(${p.hue}, 85%, 30%, ${0.25 + p.flash * 0.4})`);
    ctx.fillStyle = g;
    ctx.shadowColor = `hsl(${p.hue}, 95%, 60%)`;
    ctx.shadowBlur = 10 + p.flash * 40;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = `hsla(${p.hue}, 90%, 70%, ${0.6 + p.flash * 0.4})`;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.font = "700 16px system-ui";
    ctx.fillText(p.label, p.x, p.y + 5);
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = "12px system-ui";
    ctx.fillText(p.key.toUpperCase(), p.x, p.y + 24);
  }
  for (const s of sticks.values()) {
    ctx.save();
    ctx.shadowColor = "#fff";
    ctx.shadowBlur = 16;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(s.x, s.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// ---------------------------------------------------------------- Fondo, manos y espectro
const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

function drawBackground() {
  if (video.readyState >= 2 && video.videoWidth) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const s = Math.max(W / vw, H / vh);
    ctx.save();
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, (W - vw * s) / 2, (H - vh * s) / 2, vw * s, vh * s);
    ctx.restore();
    ctx.fillStyle = "rgba(8, 6, 18, 0.55)";
    ctx.fillRect(0, 0, W, H);
  } else {
    const g = ctx.createRadialGradient(W / 2, H * 0.4, 0, W / 2, H * 0.4, Math.max(W, H) * 0.7);
    g.addColorStop(0, "#1d1238");
    g.addColorStop(1, "#08070f");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
}

function drawHands(hands) {
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  for (const h of hands) {
    if (!h.P) continue;
    ctx.beginPath();
    for (const [a, b] of BONES) {
      ctx.moveTo(h.P[a].x, h.P[a].y);
      ctx.lineTo(h.P[b].x, h.P[b].y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

let freq = null;
function drawSpectrum() {
  if (!audio) return;
  const an = audio.analyser;
  freq ??= new Uint8Array(an.frequencyBinCount);
  an.getByteFrequencyData(freq);
  const n = 96;
  const bw = W / n;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < n; i++) {
    const v = freq[Math.floor((i / n) ** 1.6 * freq.length * 0.7)] / 255;
    if (v < 0.02) continue;
    const h = v * 140;
    ctx.fillStyle = `hsla(${280 - i * 2.5}, 90%, 60%, ${0.08 + v * 0.22})`;
    ctx.fillRect(i * bw + 1, H - h, bw - 2, h);
  }
  ctx.restore();
}

// ---------------------------------------------------------------- Modos y controles
const HINTS = {
  theremin: "↔️ Mueve la mano a los lados para cambiar la nota · ↕️ súbela para tocar más fuerte · 🤏 pellizca para vibrato · ✊ puño = silencio (también con el ratón)",
  piano: "Cada dedo es una tecla: dóblalo como si tocaras un piano · mano izquierda = graves, derecha = agudas · teclado: A S D F G H J K L Ñ",
  drums: "Golpea como con una baqueta: baja la mano rápido y frénala sobre el tambor · también con clic o con las teclas Q W E R / A S D F",
};

let currentMode = null;
function setMode(mode) {
  stopVoices();
  releaseAllFingers();
  sticks.clear();
  if (currentMode === "chords" && mode !== "chords") chordMode.exit();
  currentMode = mode;
  S.mode = mode;
  save();
  document.body.className = `mode-${mode}`;
  document.querySelectorAll("#modes button").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
  if (mode === "chords") chordMode.enter();
  else if (audio) audio.stepsPerBar = rhythmMeter() * 4;
  updateHint();
  fillSounds();
  layoutPads();
}

function updateHint() {
  $("#hint").textContent = S.mode === "chords" ? chordMode.hint() : HINTS[S.mode];
}

function fillSounds() {
  const sel = $("#sound");
  const list = Object.entries(INSTRUMENTS).filter(([k]) => S.mode !== "chords" || k !== "theremin");
  if (S.mode === "chords") list.unshift(["guitar", { label: "Guitarra acústica" }]);
  sel.innerHTML = list.map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("");
  sel.value = S.sound[S.mode] ?? (S.mode === "chords" ? "guitar" : "epiano");
}

const rhythmMeter = () => RHYTHMS[S.rhythm]?.meter ?? 4;

function syncTempo() {
  $("#tempo").value = S.tempo;
  $("#tempoVal").textContent = S.tempo;
  save();
  audio?.setTempo(S.tempo);
}

function applyAudio() {
  if (!audio) return;
  audio.setKey(S.key, isMinor(steps()));
  audio.setTempo(S.tempo);
  audio.setRhythm(S.rhythm);
}

function setupControls() {
  $("#key").innerHTML = NOTE_NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join("");
  $("#scale").innerHTML = Object.entries(SCALES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("");
  $("#rhythm").innerHTML = Object.entries(RHYTHMS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("");
  $("#key").value = S.key;
  $("#scale").value = S.scale;
  $("#rhythm").value = S.rhythm;
  $("#snap").checked = S.snap;
  $("#chords").checked = S.chords;
  $("#tempo").value = S.tempo;
  $("#tempoVal").textContent = S.tempo;

  $("#key").addEventListener("change", (e) => {
    S.key = Number(e.target.value);
    save();
    applyAudio();
  });
  $("#scale").addEventListener("change", (e) => {
    S.scale = e.target.value;
    save();
    applyAudio();
  });
  $("#sound").addEventListener("change", (e) => {
    S.sound[S.mode] = e.target.value;
    save();
    stopVoices();
  });
  $("#snap").addEventListener("change", (e) => {
    S.snap = e.target.checked;
    save();
  });
  $("#chords").addEventListener("change", (e) => {
    S.chords = e.target.checked;
    save();
  });
  $("#rhythm").addEventListener("change", (e) => setRhythm(e.target.value));
  $("#tempo").addEventListener("input", (e) => {
    S.tempo = Number(e.target.value);
    $("#tempoVal").textContent = S.tempo;
    save();
    audio?.setTempo(S.tempo);
  });
  document.querySelectorAll("#modes button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
  $("#strumMode").addEventListener("change", () => setTimeout(updateHint));
  $("#recBtn").addEventListener("click", toggleRec);
}

let lastRhythm = "pop";
function setRhythm(key) {
  S.rhythm = key;
  if (key !== "none") {
    lastRhythm = key;
    S.tempo = RHYTHMS[key].tempo;
    $("#tempo").value = S.tempo;
    $("#tempoVal").textContent = S.tempo;
  }
  $("#rhythm").value = key;
  save();
  applyAudio();
  if (S.mode === "chords") chordMode.syncMeter();
  else if (audio) audio.stepsPerBar = rhythmMeter() * 4;
}

function onStep(s) {
  if (s % 4) return;
  document.querySelectorAll("#beat i").forEach((d, i) => d.classList.toggle("on", i === s / 4));
}

let toastTimer = 0;
function toast(msg, ms = 3000) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), ms);
}

// ---------------------------------------------------------------- Grabación (video + sonido)
let rec = null;
let recStart = 0;
function toggleRec() {
  if (!audio) return;
  if (rec) {
    rec.stop();
    return;
  }
  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...audio.recDest.stream.getAudioTracks()]);
  const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((m) => MediaRecorder.isTypeSupported(m));
  const chunks = [];
  rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5e6 });
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = () => {
    const blob = new Blob(chunks, { type: mime.split(";")[0] });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `manos-musicales-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${mime.includes("mp4") ? "mp4" : "webm"}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    rec = null;
    $("#recBtn").classList.remove("recording");
    $("#recBtn").textContent = "⏺ Grabar";
    toast("🎬 Video guardado en tus descargas");
  };
  rec.start(500);
  recStart = performance.now();
  $("#recBtn").classList.add("recording");
}

// ---------------------------------------------------------------- Ratón y teclado
let mouseHand = null;
canvas.addEventListener("pointerdown", (e) => {
  if (!audio) return;
  const p = { x: e.clientX, y: e.clientY };
  if (S.mode === "theremin") {
    canvas.setPointerCapture(e.pointerId);
    mouseHand = { id: "mouse", palm: p, gesture: "open", pinching: false };
  } else if (S.mode === "drums") {
    const pad = pads.find((d) => Math.hypot(p.x - d.x, p.y - d.y) < d.r);
    if (pad) hitPad(pad, 0.85, "ratón");
  } else if (S.mode === "piano") {
    const kb = keyboardRect();
    if (p.y >= kb.y && p.y <= kb.y + kb.h && p.x >= kb.x && p.x <= kb.x + kb.w) {
      const slot = Math.floor(((p.x - kb.x) / kb.w) * kb.n);
      keyNotes.set("mouse", playSlot(slot, 0.8, p.x, kb.y));
    }
  }
});
canvas.addEventListener("pointermove", (e) => {
  if (mouseHand) mouseHand.palm = { x: e.clientX, y: e.clientY };
});
const pointerUp = () => {
  mouseHand = null;
  const n = keyNotes.get("mouse");
  if (n) {
    n.handles.forEach((h) => h.off());
    keyNotes.delete("mouse");
  }
};
canvas.addEventListener("pointerup", pointerUp);
canvas.addEventListener("pointercancel", pointerUp);

const MODES = ["chords", "theremin", "piano", "drums"];
window.addEventListener("keydown", (e) => {
  if (["SELECT", "INPUT", "TEXTAREA"].includes(e.target.tagName) || e.repeat || !audio) return;
  if (S.mode === "chords" && chordMode.onKey(e, true)) return;
  const k = e.key.toLowerCase();
  if (S.mode !== "chords" && ["1", "2", "3", "4"].includes(k)) return setMode(MODES[Number(k) - 1]);
  if (k === " ") {
    e.preventDefault();
    return setRhythm(S.rhythm === "none" ? lastRhythm : "none");
  }
  if (S.mode === "piano" && PIANO_KEYS.includes(k)) {
    const slot = PIANO_KEYS.indexOf(k);
    const kb = keyboardRect();
    keyNotes.set(k, playSlot(slot, 0.8, kb.x + (slot + 0.5) * (kb.w / kb.n), kb.y));
    return;
  }
  if (S.mode === "drums") {
    const pad = pads.find((p) => p.key === k);
    if (pad) return hitPad(pad, 0.85, "teclado");
  }
  if (k === "r") toggleRec();
});
window.addEventListener("keyup", (e) => {
  if (S.mode === "chords") chordMode.onKey(e, false);
  const n = keyNotes.get(e.key.toLowerCase());
  if (n) {
    n.handles.forEach((h) => h.off());
    keyNotes.delete(e.key.toLowerCase());
  }
});

// ---------------------------------------------------------------- Bucle
let landmarker = null;
let lastVideoTime = -1;
let last = performance.now();

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = now / 1000;

  let res = null;
  if (window.__musicTestDetect) res = window.__musicTestDetect(now);
  else if (landmarker && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    res = landmarker.detectForVideo(video, now);
  }
  if (res) tracker.update(res, makeScreenMap(video.videoWidth || 1280, video.videoHeight || 720, W, H), t);
  const hands = tracker.hands;

  if (audio) {
    if (S.mode === "chords") chordMode.update(hands, !!res, t, dt);
    else if (S.mode === "theremin") updateTheremin(mouseHand ? [...hands, mouseHand] : hands);
    else if (S.mode === "piano") updatePiano(hands, !!res);
    else updateDrums(hands, !!res);
  }

  drawBackground();
  drawSpectrum();
  if (S.mode === "theremin") drawTheremin(mouseHand ? [...hands, mouseHand] : hands);
  drawHands(hands);
  if (S.mode === "piano") drawPiano(hands);
  if (S.mode === "drums") drawDrums(dt);
  if (S.mode === "chords") chordMode.draw(ctx, dt, t);
  drawParticles(dt);

  if (rec) {
    const s = Math.floor((now - recStart) / 1000);
    $("#recBtn").textContent = `⏹ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }
}

async function createLandmarker() {
  const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
  const opts = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: "VIDEO",
    numHands: 2,
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
  });
  try {
    return await HandLandmarker.createFromOptions(fileset, opts("GPU"));
  } catch (e) {
    console.warn("GPU no disponible, usando CPU", e);
    return HandLandmarker.createFromOptions(fileset, opts("CPU"));
  }
}
const ready = createLandmarker().then((l) => (landmarker = l));

async function start() {
  const btn = $("#startBtn");
  btn.disabled = true;
  btn.textContent = "Iniciando…";
  audio = new AudioEngine();
  audio.onStep = onStep;
  audio.onSchedule = (...a) => chordMode.onSchedule(...a);
  await audio.ctx.resume();
  applyAudio();
  chordMode.onAudioReady();
  try {
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
      audio: false,
    });
    await video.play();
    await ready;
    $("#start").classList.add("hidden");
    toast("🎶 ¡Listo! Muestra tus manos a la cámara");
  } catch (e) {
    console.error(e);
    $("#start").classList.add("hidden");
    toast(
      e.name === "NotAllowedError" || e.name === "NotFoundError"
        ? "Sin cámara: puedes tocar con el ratón y el teclado"
        : `No se pudo iniciar la cámara (${e.message}). Puedes tocar con el ratón y el teclado.`,
      6000,
    );
  }
}

window.__music = {
  S,
  setMode,
  setRhythm,
  get audio() {
    return audio;
  },
  get pads() {
    return pads;
  },
  tracker,
  get chordMode() {
    return chordMode;
  },
};
const chordMode = createChordMode({
  S,
  save,
  audio: () => audio,
  dims: () => ({ W, H, TOP }),
  burst,
  log: logEvent,
  toast,
  setRhythm,
  syncTempo,
  rhythmMeter,
});

window.addEventListener("resize", resize);
$("#startBtn").addEventListener("click", start);
setupControls();
chordMode.setup();
resize();
setMode(S.mode);
requestAnimationFrame(loop);
