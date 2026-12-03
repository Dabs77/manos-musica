// Seguimiento de manos: identidad estable, suavizado, gestos y flexión de cada dedo.

class OneEuro {
  constructor(minCutoff = 1.5, beta = 0.02) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.x = null;
    this.dx = 0;
    this.t = 0;
  }
  static a(cutoff, dt) {
    return 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
  }
  filter(x, t) {
    if (this.x === null) {
      this.x = x;
      this.t = t;
      return x;
    }
    const dt = Math.max(t - this.t, 1e-3);
    this.t = t;
    this.dx += OneEuro.a(1, dt) * ((x - this.x) / dt - this.dx);
    this.x += OneEuro.a(this.minCutoff + this.beta * Math.abs(this.dx), dt) * (x - this.x);
    return this.x;
  }
}

class Point2Filter {
  constructor() {
    this.fx = new OneEuro();
    this.fy = new OneEuro();
  }
  filter(p, t) {
    return { x: this.fx.filter(p.x, t), y: this.fy.filter(p.y, t) };
  }
}

const PINCH_ON = 0.32;
const PINCH_OFF = 0.48;

export const TIPS = [4, 8, 12, 16, 20];
export const BASES = [2, 5, 9, 13, 17];

/** landmark normalizado → píxeles de pantalla (video en "cover" y en espejo). */
export function makeScreenMap(videoW, videoH, W, H) {
  const s = Math.max(W / videoW, H / videoH);
  const dw = videoW * s;
  const dh = videoH * s;
  return (p) => ({ x: W - (p.x * dw + (W - dw) / 2), y: p.y * dh + (H - dh) / 2 });
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const v3 = (p) => [p.x, p.y, p.z ?? 0];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
function bend(a, b, c) {
  // ángulo (grados) entre los segmentos a→b y b→c: 0 = recto
  const u = sub(b, a);
  const w = sub(c, b);
  const d = (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / (len(u) * len(w) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI;
}

/** Flexión de cada dedo en grados aprox. (0 = estirado). Usa los puntos 3D si existen. */
export function fingerCurls(wl, P) {
  const L = (wl ?? P).map(v3);
  const palm = len(sub(L[9], L[0])) || 1;
  // pulgar: qué tan cerca está su punta del nudillo del índice (pulgar recogido → más "flexión")
  const thumb = Math.max(0, (1 - len(sub(L[4], L[5])) / palm) * 120);
  const others = [[5, 6, 7], [9, 10, 11], [13, 14, 15], [17, 18, 19]].map(([m, p, d]) => bend(L[0], L[m], L[p]) + bend(L[m], L[p], L[d]));
  return [thumb, ...others];
}

function gestureOf(P, size) {
  const wrist = P[0];
  const ext = (tip, pip) => dist(P[tip], wrist) > dist(P[pip], wrist) * 1.12;
  const n = ext(8, 6) + ext(12, 10) + ext(16, 14) + ext(20, 18);
  const tucked = [[8, 5], [12, 9], [16, 13]].every(([tip, mcp]) => dist(P[tip], P[mcp]) < size * 0.42);
  if (n === 0 && tucked) return "fist";
  if (n >= 4) return "open";
  return "other";
}

export class HandTracker {
  constructor() {
    this.hands = [];
    this.lost = [];
    this.nextId = 1;
  }

  update(res, map, t) {
    const prev = this.hands;
    const found = (res.landmarks ?? []).map((lm, i) => ({ P: lm.map(map), wl: res.worldLandmarks?.[i] }));
    const used = new Set();
    const next = [];
    for (const f of found) {
      const size = dist(f.P[0], f.P[9]);
      let best = null;
      let bd = Infinity;
      for (const h of prev) {
        if (used.has(h.id)) continue;
        const d = dist(h.P[0], f.P[0]);
        if (d < bd) {
          bd = d;
          best = h;
        }
      }
      const h = best && bd < size * 2.5 ? best : { id: this.nextId++, pinching: false, pf: new Point2Filter(), t: t };
      used.add(h.id);
      const P = f.P;
      const gesture = gestureOf(P, size);
      const pinchRatio = dist(P[4], P[8]) / size;
      const was = h.pinching;
      const pinching = gesture !== "fist" && (was ? pinchRatio < PINCH_OFF : pinchRatio < PINCH_ON);
      const rawPalm = {
        x: (P[0].x + P[5].x + P[9].x + P[13].x + P[17].x) / 5,
        y: (P[0].y + P[5].y + P[9].y + P[13].y + P[17].y) / 5,
      };
      next.push(
        Object.assign(h, {
          P,
          wl: f.wl,
          size,
          gesture,
          pinching,
          palm: h.pf.filter(rawPalm, t),
          curls: fingerCurls(f.wl, P),
          dt: Math.max(t - h.t, 1 / 120),
          t,
        }),
      );
    }
    this.lost = prev.filter((h) => !used.has(h.id));
    this.hands = next;
    return next;
  }
}
