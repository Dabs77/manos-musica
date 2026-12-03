// Prueba de punta a punta: reemplaza la cámara por manos sintéticas y ejecuta un guion por los tres modos.
// Deja cada evento musical en window.__musicLog y las marcas del guion en window.__musicMarks.
(() => {
  const W = innerWidth;
  const H = innerHeight;
  const M = window.__music;
  const marks = (window.__musicMarks = []);

  const MCP = [[-30, -85], [-8, -90], [14, -86], [34, -78]];
  // pose: { open: true } o { bent: [índices de dedo 0–4 doblados] }
  function hand(bent = []) {
    const P = new Array(21);
    P[0] = [0, 0];
    MCP.forEach(([mx, my], k) => {
      const f = k + 1;
      const i = 5 + k * 4;
      P[i] = [mx, my];
      if (bent.includes(f)) {
        P[i + 1] = [mx, my - 25];
        P[i + 2] = [mx + 2, my - 8];
        P[i + 3] = [mx + 3, my + 8];
      } else {
        P[i + 1] = [mx, my - 40];
        P[i + 2] = [mx, my - 65];
        P[i + 3] = [mx, my - 85];
      }
    });
    const thumb = bent.includes(0) ? [[-25, -20], [-32, -40], [-26, -52], [-18, -56]] : [[-30, -15], [-55, -30], [-78, -45], [-98, -58]];
    thumb.forEach((p, k) => (P[1 + k] = p));
    return P;
  }
  function toLm(pts) {
    const v = document.querySelector("#video");
    const vw = v.videoWidth || 1280;
    const vh = v.videoHeight || 720;
    const sc = Math.max(W / vw, H / vh);
    const dw = vw * sc;
    const dh = vh * sc;
    return {
      lm: pts.map(([x, y]) => ({ x: (W - x - (W - dw) / 2) / dw, y: (y - (H - dh) / 2) / dh, z: 0 })),
      wl: pts.map(([x, y]) => ({ x: -(x - pts[0][0]) / 900, y: (y - pts[0][1]) / 900, z: 0 })),
    };
  }
  // ancla: "palm" (centro de la palma) o "stick" (entre índice y medio)
  function place(sx, sy, bent = [], anchor = "palm") {
    const P = hand(bent);
    const ids = anchor === "palm" ? [0, 5, 9, 13, 17] : [8, 12];
    const ax = ids.reduce((a, i) => a + P[i][0], 0) / ids.length;
    const ay = ids.reduce((a, i) => a + P[i][1], 0) / ids.length;
    return toLm(P.map(([x, y]) => [sx - ax + x, sy - ay + y]));
  }
  const lerp = (a, b, k) => a + (b - a) * Math.max(0, Math.min(1, k));
  const pad = (k) => M.pads.find((p) => p.k === k);
  const L = [W * 0.3, H * 0.5];
  const R = [W * 0.7, H * 0.5];

  const S = [
    // 🎻 theremín: barrido de izquierda a derecha, arriba
    [0.0, 0.3, () => (M.setMode("theremin"), [])],
    [0.3, 2.3, (k) => [place(lerp(W * 0.08, W * 0.92, k), H * 0.35)], "theremin-sweep"],
    [2.3, 2.8, () => [place(W * 0.92, H * 0.35, [0, 1, 2, 3, 4])], "theremin-fist"],
    [2.8, 3.1, () => (M.setMode("piano"), [])],
    // 🎹 piano: dos manos quietas, luego dedos uno a uno
    [3.1, 3.8, () => [place(...L), place(...R)]],
    [3.8, 4.1, () => [place(...L, [1]), place(...R)]],
    [4.1, 4.4, () => [place(...L), place(...R)]],
    [4.4, 4.7, () => [place(...L, [0]), place(...R)]],
    [4.7, 5.0, () => [place(...L), place(...R)]],
    [5.0, 5.3, () => [place(...L), place(...R, [2])]],
    [5.3, 5.6, () => [place(...L), place(...R)]],
    [5.6, 5.9, () => [place(...L), place(...R, [4])]],
    [5.9, 6.3, () => [place(...L), place(...R, [1, 2])], "piano"],
    [6.3, 6.6, () => (M.setMode("drums"), [])],
    // 🥁 batería: golpe a la caja, otro golpe, luego al bombo
    [6.6, 7.0, () => [place(pad("snare").x, pad("snare").y - pad("snare").r * 2.2, [], "stick")]],
    [7.0, 7.12, (k) => [place(pad("snare").x, lerp(pad("snare").y - pad("snare").r * 2.2, pad("snare").y, k), [], "stick")]],
    [7.12, 7.5, () => [place(pad("snare").x, pad("snare").y, [], "stick")]],
    [7.5, 7.8, (k) => [place(pad("snare").x, lerp(pad("snare").y, pad("snare").y - pad("snare").r * 2.2, k), [], "stick")]],
    [7.8, 7.92, (k) => [place(pad("snare").x, lerp(pad("snare").y - pad("snare").r * 2.2, pad("snare").y, k), [], "stick")]],
    [7.92, 8.3, () => [place(pad("snare").x, pad("snare").y, [], "stick")]],
    [8.3, 8.6, () => [place(pad("kick").x, pad("kick").y - pad("kick").r * 2.2, [], "stick")]],
    [8.6, 8.72, (k) => [place(pad("kick").x, lerp(pad("kick").y - pad("kick").r * 2.2, pad("kick").y, k), [], "stick")]],
    [8.72, 9.2, () => [place(pad("kick").x, pad("kick").y, [], "stick")], "drums"],
    // ritmo de acompañamiento
    [9.2, 9.3, () => (M.setRhythm("reggaeton"), window.__steps0 = M.audio.stepCount, [])],
    [9.3, 11.0, () => [], "rhythm"],
    [11.0, 11.1, () => (M.setRhythm("none"), [])],
  ];

  let t0 = null;
  const done = new Set();
  window.__musicTestDetect = (now) => {
    t0 ??= now;
    const t = (now - t0) / 1000;
    const seg = S.find(([a, b]) => t >= a && t < b);
    if (!seg) {
      window.__musicTestDone = true;
      return { landmarks: [], worldLandmarks: [] };
    }
    const [a, b, fn, mark] = seg;
    const hands = fn((t - a) / (b - a));
    if (mark && !done.has(mark) && t > b - 0.06) {
      done.add(mark);
      marks.push({ mark, t: +t.toFixed(2), steps: M.audio.stepCount - (window.__steps0 ?? 0) });
    }
    return { landmarks: hands.map((h) => h.lm), worldLandmarks: hands.map((h) => h.wl) };
  };
})();
