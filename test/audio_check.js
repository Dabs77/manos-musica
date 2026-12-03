// Verifica que de verdad salga sonido (no solo que se disparen eventos): mide el nivel en el analizador
// después de rasguear cada acorde con cada sonido, y revisa que los buffers de guitarra no tengan NaN.
(async () => {
  const M = window.__music;
  const CM = M.chordMode;
  const a = M.audio;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rms = () => {
    const d = new Float32Array(a.analyser.fftSize);
    a.analyser.getFloatTimeDomainData(d);
    let s = 0;
    for (const v of d) s += v * v;
    return Math.sqrt(s / d.length);
  };
  const out = { nan: 0, results: [] };
  M.setMode("chords");
  M.S.strum = "change";
  M.setRhythm("none");
  await sleep(300);
  for (const sound of ["guitar", "epiano", "strings", "organ"]) {
    M.S.sound.chords = sound;
    for (const n of [1, 2, 3, 4]) {
      CM.onKey({ key: String(n), preventDefault() {} }, true);
      let peak = 0;
      for (let i = 0; i < 10; i++) {
        await sleep(40);
        peak = Math.max(peak, rms());
      }
      CM.onKey({ key: String(n), preventDefault() {} }, false);
      out.results.push({ sound, chord: CM.C.chord?.name, rms: +peak.toFixed(4) });
      CM.onKey({ key: "0", preventDefault() {} }, true);
      CM.onKey({ key: "0", preventDefault() {} }, false);
      await sleep(250);
    }
  }
  for (const { buf } of a.ksCache.values()) for (const v of buf.getChannelData(0)) if (!Number.isFinite(v)) out.nan++;
  // rasgueo automático durante 1,5 s
  M.S.sound.chords = "guitar";
  M.S.strum = "auto";
  M.setMode("theremin");
  M.setMode("chords");
  CM.onKey({ key: "1", preventDefault() {} }, true);
  let autoPeak = 0;
  for (let i = 0; i < 30; i++) {
    await sleep(50);
    autoPeak = Math.max(autoPeak, rms());
  }
  CM.onKey({ key: "1", preventDefault() {} }, false);
  out.auto = +autoPeak.toFixed(4);
  window.__audioCheck = out;
})();
