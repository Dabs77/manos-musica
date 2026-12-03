// Prueba del modo 🎸 Acordes y canciones con manos sintéticas:
// rasgueo con la otra mano, puño = silencio, una canción completa en Práctica y otra Al ritmo.
(() => {
  const W = innerWidth;
  const H = innerHeight;
  const M = window.__music;
  const CM = M.chordMode;
  const marks = (window.__musicMarks = []);

  const MCP = [[-30, -85], [-8, -90], [14, -86], [34, -78]];
  function hand(bent = []) {
    const P = new Array(21);
    P[0] = [0, 0];
    MCP.forEach(([mx, my], k) => {
      const i = 5 + k * 4;
      P[i] = [mx, my];
      if (bent.includes(k + 1)) {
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
  function place(sx, sy, bent = []) {
    const P = hand(bent);
    const ids = [0, 5, 9, 13, 17];
    const ax = ids.reduce((a, i) => a + P[i][0], 0) / 5;
    const ay = ids.reduce((a, i) => a + P[i][1], 0) / 5;
    const pts = P.map(([x, y]) => [sx - ax + x, sy - ay + y]);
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
  // gesto (número de dedos) → dedos doblados
  const BENT = { 0: [0, 1, 2, 3, 4], 1: [0, 2, 3, 4], 2: [0, 3, 4], 3: [0, 4], 4: [0], 5: [], 6: [1, 2, 3] };
  const LX = W * 0.22;
  const RX = W * 0.48;
  const Y = H * 0.6;
  const chordHand = (n) => place(LX, Y, BENT[n]);
  const gestureFor = (chord) => CM.C.palette.findIndex((c) => c.name === chord.name) + 1;
  const mark = (m) => marks.push({ mark: m, t: +performance.now().toFixed(0) });

  let phase = "gestures";
  let t0 = null;
  let tp = 0;
  const go = (p, now) => {
    phase = p;
    tp = now;
    mark(p);
  };

  window.__musicTestDetect = (now) => {
    if (t0 === null) {
      t0 = now;
      M.S.songId = "libre";
      CM.loadSong();
      M.S.strum = "change";
      go("gestures", now);
    }
    const t = (now - tp) / 1000;
    const out = (hs) => ({ landmarks: hs.map((h) => h.lm), worldLandmarks: hs.map((h) => h.wl) });

    if (phase === "gestures") {
      // libre en Do: recorre los 6 gestos y el puño
      const seq = [1, 2, 3, 4, 5, 6, 0];
      const i = Math.floor(t / 0.4);
      if (i >= seq.length) {
        M.S.strum = "hand";
        go("strum", now);
        return out([]);
      }
      return out([chordHand(seq[i])]);
    }
    if (phase === "strum") {
      // mano izquierda en ✌️ (Fa); la derecha baja y sube dos veces
      const cycle = (t % 0.6) / 0.6;
      const y = cycle < 0.5 ? Y - 120 + cycle * 2 * 240 : Y + 120 - (cycle - 0.5) * 2 * 240;
      if (t > 2.4) {
        M.S.songId = "estrellita";
        M.S.songPlay = "practice";
        M.S.strum = "auto";
        CM.loadSong();
        CM.startSong();
        go("practice", now);
        return out([]);
      }
      return out([chordHand(2), place(RX, t < 0.5 ? Y - 120 : y)]);
    }
    if (phase === "practice") {
      const C = CM.C;
      if (!C.running) {
        M.S.songId = "cumple";
        M.S.songPlay = "rhythm";
        CM.loadSong();
        CM.startSong();
        go("rhythm", now);
        return out([]);
      }
      // sigue la canción: hace el acorde que se pide
      return out([chordHand(gestureFor(C.steps[C.stepPos].chord))]);
    }
    if (phase === "rhythm") {
      const C = CM.C;
      if (!C.running && t > 1) {
        go("done", now);
        window.__musicTestDone = true;
        return out([]);
      }
      // al ritmo: muestra el acorde del segmento actual (lo que leería alguien siguiendo la letra)
      const seg = C.segments[C.pos];
      return out(seg ? [chordHand(gestureFor(seg.chord))] : []);
    }
    return out([]);
  };
})();
