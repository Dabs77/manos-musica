// Motor de sonido con Web Audio: instrumentos sintetizados, batería, acompañamiento y salida para grabar.
import { mtof } from "./music.js";

export const INSTRUMENTS = {
  theremin: {
    label: "Theremín clásico",
    oscs: [
      { type: "sine", gain: 0.85 },
      { type: "triangle", ratio: 2, gain: 0.1 },
    ],
    adsr: [0.03, 0.1, 1, 0.3],
    reverb: 0.35,
    delay: 0.2,
  },
  epiano: {
    label: "Piano eléctrico",
    oscs: [{ type: "sine", gain: 1 }, { type: "triangle", ratio: 2, gain: 0.08 }],
    fm: { ratio: 1, index: 1.6, decay: 0.7 },
    adsr: [0.003, 1.4, 0.15, 0.45],
    reverb: 0.25,
    gain: 1.2,
  },
  synth: {
    label: "Sintetizador",
    oscs: [
      { type: "sawtooth", detune: -8, gain: 0.45 },
      { type: "sawtooth", detune: 8, gain: 0.45 },
      { type: "square", ratio: 0.5, gain: 0.15 },
    ],
    filter: { freq: 1800, q: 5, env: 2.5 },
    adsr: [0.005, 0.3, 0.55, 0.35],
    reverb: 0.2,
    delay: 0.18,
    gain: 0.8,
  },
  bells: {
    label: "Campanas",
    oscs: [{ type: "sine", gain: 1 }],
    fm: { ratio: 3.5, index: 3.5, decay: 1.6 },
    adsr: [0.002, 2.4, 0, 1.4],
    reverb: 0.45,
    delay: 0.22,
  },
  organ: {
    label: "Órgano",
    oscs: [1, 2, 3, 4, 6].map((ratio, i) => ({ type: "sine", ratio, gain: [0.55, 0.35, 0.2, 0.14, 0.08][i] })),
    adsr: [0.01, 0.1, 0.9, 0.12],
    reverb: 0.3,
  },
  strings: {
    label: "Cuerdas",
    oscs: [
      { type: "sawtooth", detune: -12, gain: 0.35 },
      { type: "sawtooth", detune: 12, gain: 0.35 },
      { type: "sawtooth", ratio: 0.5, gain: 0.2 },
    ],
    filter: { freq: 1500, q: 0.8, env: 0 },
    adsr: [0.22, 0.4, 0.8, 0.9],
    reverb: 0.5,
    gain: 0.9,
  },
};

export const DRUMS = {
  crash: "Platillo",
  hho: "Hi-hat abierto",
  tomH: "Tom alto",
  clap: "Palmas",
  hhc: "Hi-hat",
  snare: "Caja",
  kick: "Bombo",
  tomL: "Tom bajo",
};

// Patrones de 16 semicorcheas. bass: [paso, intervalo en semitonos sobre la raíz del compás]
export const RHYTHMS = {
  none: { label: "Sin ritmo" },
  pop: {
    label: "Pop",
    tempo: 100,
    kick: [0, 7, 8],
    snare: [4, 12],
    hhc: [0, 2, 4, 6, 8, 10, 12, 14],
    bass: [[0, 0], [3, 0], [6, 0], [8, 0], [11, 7], [14, 0]],
  },
  reggaeton: {
    label: "Reggaetón",
    tempo: 94,
    kick: [0, 4, 8, 12],
    snare: [3, 6, 11, 14],
    hhc: [2, 10],
    bass: [[0, 0], [3, 0], [6, 0], [8, 0], [11, 0], [14, 7]],
  },
  cumbia: {
    label: "Cumbia",
    tempo: 92,
    kick: [0, 8],
    tomL: [6, 14],
    shaker: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    bass: [[0, 0], [8, 7]],
  },
  rock: {
    label: "Rock",
    tempo: 118,
    kick: [0, 6, 8, 10],
    snare: [4, 12],
    hhc: [0, 2, 4, 6, 8, 10, 12, 14],
    bass: [[0, 0], [2, 0], [4, 0], [6, 0], [8, 0], [10, 0], [12, 0], [14, 0]],
  },
  vals: {
    label: "Vals (3/4)",
    tempo: 110,
    meter: 3,
    kick: [0],
    hhc: [4, 8],
    shaker: [4, 8],
    bass: [[0, 0], [8, 7]],
  },
  clic: { label: "Metrónomo", tempo: 90, click: true },
};

export class AudioEngine {
  constructor() {
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "interactive" }));
    this.master = ctx.createGain();
    this.master.gain.value = 0.85;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.75;
    this.master.connect(comp).connect(this.analyser).connect(ctx.destination);
    this.recDest = ctx.createMediaStreamDestination();
    comp.connect(this.recDest);

    // Reverberación (impulso sintético) y eco
    const conv = ctx.createConvolver();
    conv.buffer = this.#impulse(2.8, 2.6);
    this.reverbIn = ctx.createGain();
    const wet = ctx.createGain();
    wet.gain.value = 0.9;
    this.reverbIn.connect(conv).connect(wet).connect(this.master);

    this.delayIn = ctx.createGain();
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = 0.32;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const lp = ctx.createBiquadFilter();
    lp.frequency.value = 2600;
    this.delayIn.connect(delay).connect(lp).connect(fb).connect(delay);
    lp.connect(this.master);

    this.drumBus = ctx.createGain();
    this.drumBus.gain.value = 0.9;
    this.drumBus.connect(this.master);
    const drumVerb = ctx.createGain();
    drumVerb.gain.value = 0.08;
    this.drumBus.connect(drumVerb).connect(this.reverbIn);

    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // acompañamiento
    this.tempo = 96;
    this.keyPc = 0;
    this.minor = false;
    this.rhythm = RHYTHMS.none;
    this.step = 0;
    this.stepCount = 0;
    this.timer = null;
    this.onStep = null;
    this.onSchedule = null; // (paso absoluto, paso en el compás, compás, tiempo, duración de semicorchea)
    this.transport = false; // el reloj corre aunque no haya ritmo (rasgueo automático, canciones)
    this.stepsPerBar = 16;
    this.bassRoot = null; // función opcional: raíz del bajo según el acorde que tocas

    // guitarra (Karplus-Strong): cuerpo de la guitarra y cuerdas que suenan
    this.guitarBus = ctx.createGain();
    this.guitarBus.gain.value = 1;
    const body = ctx.createBiquadFilter();
    body.type = "peaking";
    body.frequency.value = 110;
    body.gain.value = 5;
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 5200;
    this.guitarBus.connect(body).connect(tone).connect(this.master);
    const gv = ctx.createGain();
    gv.gain.value = 0.18;
    tone.connect(gv).connect(this.reverbIn);
    this.ksCache = new Map();
    this.strings = [];
  }

  // ------------------------------------------------------------ Guitarra
  #ks(midi) {
    if (this.ksCache.has(midi)) return this.ksCache.get(midi);
    const sr = this.ctx.sampleRate;
    const f = mtof(midi);
    const N = Math.max(2, Math.floor(sr / f - 0.5));
    const len = Math.floor(sr * 3.2);
    const buf = this.ctx.createBuffer(1, len, sr);
    const y = buf.getChannelData(0);
    // excitación: ruido suavizado (púa) sin componente continua
    let lp = 0;
    let mean = 0;
    for (let i = 0; i < N; i++) {
      lp = lp * 0.45 + (Math.random() * 2 - 1) * 0.55;
      y[i] = lp;
      mean += lp / N;
    }
    for (let i = 0; i < N; i++) y[i] -= mean;
    const rho = midi < 52 ? 0.9975 : 0.996;
    // filtro promedio de Karplus-Strong (la primera muestra no tiene vecina anterior)
    y[N] = rho * y[0];
    for (let i = N + 1; i < len; i++) y[i] = rho * 0.5 * (y[i - N] + y[i - N - 1]);
    for (let i = len - 2000; i < len; i++) y[i] *= (len - i) / 2000;
    const out = { buf, rate: (f * (N + 0.5)) / sr };
    this.ksCache.set(midi, out);
    return out;
  }

  /** Prepara los sonidos de guitarra de antemano para que no haya tirones al tocar. */
  warmGuitar(midis) {
    for (const m of midis) this.#ks(m);
  }

  pluck(string, midi, vel, t = this.now) {
    const { buf, rate } = this.#ks(midi);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = vel * 0.55;
    src.connect(g).connect(this.guitarBus);
    src.start(t);
    // la cuerda que se vuelve a tocar apaga su sonido anterior
    const prev = this.strings[string];
    if (prev) {
      prev.g.gain.setTargetAtTime(0, t, 0.012);
      prev.src.stop(t + 0.1);
    }
    this.strings[string] = { src, g };
  }

  /** Apaga las cuerdas (mano en puño). */
  mute(t = this.now) {
    for (const s of this.strings) {
      if (!s) continue;
      s.g.gain.setTargetAtTime(0, t, 0.03);
      s.src.stop(t + 0.3);
    }
    this.strings = [];
  }

  /** Rasgueo de guitarra: dir 1 = hacia abajo (de graves a agudos), -1 = hacia arriba. */
  strum(notes, dir = 1, vel = 0.8, t = this.now) {
    const idx = notes.map((_, i) => i);
    const order = dir > 0 ? idx : idx.slice(-4).reverse(); // hacia arriba se tocan las agudas
    const gap = 0.022 - vel * 0.01;
    order.forEach((i, k) => this.pluck(i, notes[i], vel * (dir > 0 ? 1 : 0.7) * (0.85 + Math.random() * 0.15), t + k * gap));
  }

  get now() {
    return this.ctx.currentTime;
  }

  #impulse(seconds, decay) {
    const { ctx } = this;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = buf.getChannelData(c);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len) ** decay;
    }
    return buf;
  }

  #route(node, I) {
    node.connect(this.master);
    for (const [amount, bus] of [[I.reverb, this.reverbIn], [I.delay, this.delayIn]]) {
      if (!amount) continue;
      const g = this.ctx.createGain();
      g.gain.value = amount;
      node.connect(g).connect(bus);
    }
  }

  #oscs(I, f, dest, t) {
    return I.oscs.map((o) => {
      const osc = this.ctx.createOscillator();
      osc.type = o.type;
      osc.frequency.setValueAtTime(f * (o.ratio ?? 1), t);
      osc.detune.value = o.detune ?? 0;
      osc.ratio = o.ratio ?? 1;
      const g = this.ctx.createGain();
      g.gain.value = o.gain;
      osc.connect(g).connect(dest);
      osc.start(t);
      return osc;
    });
  }

  /** Nota con envolvente; devuelve { off() }. */
  noteOn(midi, vel = 0.8, instKey = "epiano", t = this.now) {
    const { ctx } = this;
    const I = INSTRUMENTS[instKey] ?? INSTRUMENTS.epiano;
    const f = mtof(midi);
    const [a, d, s, r] = I.adsr;
    const peak = vel * 0.24 * (I.gain ?? 1);
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(peak, t + a);
    out.gain.setTargetAtTime(peak * s, t + a, d / 3);
    let dest = out;
    if (I.filter) {
      const fl = ctx.createBiquadFilter();
      fl.type = "lowpass";
      fl.Q.value = I.filter.q;
      fl.frequency.setValueAtTime(I.filter.freq * (1 + I.filter.env * vel), t);
      fl.frequency.setTargetAtTime(I.filter.freq, t + 0.01, 0.2);
      fl.connect(out);
      dest = fl;
    }
    const oscs = this.#oscs(I, f, dest, t);
    if (I.fm) {
      const mod = ctx.createOscillator();
      mod.frequency.value = f * I.fm.ratio;
      const mg = ctx.createGain();
      mg.gain.setValueAtTime(f * I.fm.index * (0.5 + vel * 0.5), t);
      mg.gain.setTargetAtTime(f * I.fm.index * 0.08, t, I.fm.decay / 3);
      mod.connect(mg);
      oscs.forEach((o) => mg.connect(o.frequency));
      mod.start(t);
      oscs.push(mod);
    }
    this.#route(out, I);
    let done = false;
    const off = (t2 = this.now) => {
      if (done) return;
      done = true;
      out.gain.cancelScheduledValues(t2);
      out.gain.setValueAtTime(out.gain.value, t2);
      out.gain.setTargetAtTime(0, t2, r / 4);
      oscs.forEach((o) => o.stop(t2 + r * 1.6 + 0.05));
    };
    // seguridad: ninguna nota queda sonando para siempre
    setTimeout(() => off(), 12000);
    return { off };
  }

  /** Voz continua (theremín): se le cambia nota, volumen y vibrato en vivo. */
  continuous(instKey = "theremin") {
    const { ctx } = this;
    const I = INSTRUMENTS[instKey] ?? INSTRUMENTS.theremin;
    const t = this.now;
    const out = ctx.createGain();
    out.gain.value = 0;
    const fl = ctx.createBiquadFilter();
    fl.type = "lowpass";
    fl.frequency.value = 1200;
    fl.Q.value = I.filter ? I.filter.q * 0.5 : 0.7;
    fl.connect(out);
    const oscs = this.#oscs(I, 261.6, fl, t);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.5;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 6;
    lfo.connect(lfoGain);
    oscs.forEach((o) => lfoGain.connect(o.detune));
    lfo.start(t);
    let mod = null;
    let mg = null;
    if (I.fm) {
      mod = ctx.createOscillator();
      mg = ctx.createGain();
      mod.connect(mg);
      oscs.forEach((o) => mg.connect(o.frequency));
      mod.start(t);
    }
    this.#route(out, I);
    let first = true;
    const gain = 0.26 * (I.gain ?? 1);
    return {
      set: ({ midi, level, vibrato = 6, glide = 0.05 }) => {
        const now = this.now;
        const f = mtof(midi);
        for (const o of oscs) {
          if (first) o.frequency.setValueAtTime(f * o.ratio, now);
          else o.frequency.setTargetAtTime(f * o.ratio, now, glide);
        }
        if (mod) {
          mod.frequency.setTargetAtTime(f * I.fm.ratio, now, glide);
          mg.gain.setTargetAtTime(f * I.fm.index * 0.25, now, glide);
        }
        first = false;
        out.gain.setTargetAtTime(level * gain, now, 0.04);
        fl.frequency.setTargetAtTime(400 + level * (I.filter ? I.filter.freq * 2 : 5000), now, 0.05);
        lfoGain.gain.setTargetAtTime(vibrato, now, 0.12);
      },
      stop: () => {
        const now = this.now;
        out.gain.setTargetAtTime(0, now, 0.08);
        [...oscs, lfo, ...(mod ? [mod] : [])].forEach((o) => o.stop(now + 0.7));
      },
    };
  }

  // ------------------------------------------------------------ Batería sintetizada
  #noise(t, dur) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.start(t, Math.random());
    s.stop(t + dur);
    return s;
  }

  #env(t, peak, decay, attack = 0.001) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }

  #filter(type, freq, q = 0.7) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  #tone(t, type, f0, f1, sweep, peak, decay, dest = this.drumBus) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + sweep);
    o.connect(this.#env(t, peak, decay)).connect(dest);
    o.start(t);
    o.stop(t + decay + 0.05);
  }

  drum(k, vel = 0.9, t = this.now) {
    const bus = this.drumBus;
    switch (k) {
      case "kick":
        this.#tone(t, "sine", 165, 42, 0.13, vel * 1.15, 0.45);
        this.#noise(t, 0.01).connect(this.#filter("lowpass", 3000)).connect(this.#env(t, vel * 0.25, 0.01)).connect(bus);
        break;
      case "snare":
        this.#noise(t, 0.25).connect(this.#filter("highpass", 1400)).connect(this.#env(t, vel * 0.6, 0.18)).connect(bus);
        this.#tone(t, "triangle", 200, 170, 0.08, vel * 0.45, 0.1);
        break;
      case "hhc":
        this.#noise(t, 0.08).connect(this.#filter("highpass", 7500)).connect(this.#env(t, vel * 0.32, 0.045)).connect(bus);
        break;
      case "hho":
        this.#noise(t, 0.5).connect(this.#filter("highpass", 7000)).connect(this.#env(t, vel * 0.3, 0.34)).connect(bus);
        break;
      case "shaker":
        this.#noise(t, 0.06).connect(this.#filter("bandpass", 6000, 1.2)).connect(this.#env(t, vel * 0.3, 0.035, 0.008)).connect(bus);
        break;
      case "clap": {
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        for (let i = 0; i < 3; i++) {
          g.gain.setValueAtTime(vel * 0.75, t + i * 0.011);
          g.gain.exponentialRampToValueAtTime(0.02, t + i * 0.011 + 0.009);
        }
        g.gain.setValueAtTime(vel * 0.75, t + 0.034);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
        this.#noise(t, 0.3).connect(this.#filter("bandpass", 1300, 0.9)).connect(g).connect(bus);
        break;
      }
      case "tomH":
        this.#tone(t, "sine", 250, 165, 0.22, vel * 0.85, 0.32);
        break;
      case "tomL":
        this.#tone(t, "sine", 145, 92, 0.3, vel * 0.95, 0.42);
        break;
      case "crash": {
        this.#noise(t, 1.8).connect(this.#filter("highpass", 4200)).connect(this.#env(t, vel * 0.42, 1.6)).connect(bus);
        const hp = this.#filter("highpass", 7000);
        const env = this.#env(t, vel * 0.1, 1.0);
        hp.connect(env).connect(bus);
        for (const f of [205.3, 304.4, 369.6, 522.7, 540, 800]) {
          const o = this.ctx.createOscillator();
          o.type = "square";
          o.frequency.value = f;
          o.connect(hp);
          o.start(t);
          o.stop(t + 1.1);
        }
        break;
      }
      case "click":
        this.#tone(t, "sine", vel > 0.8 ? 1760 : 1180, vel > 0.8 ? 1760 : 1180, 0.01, 0.35, 0.03);
        break;
    }
  }

  bass(midi, t, dur) {
    const { ctx } = this;
    const f = mtof(midi);
    const fl = this.#filter("lowpass", 520, 4);
    fl.frequency.setValueAtTime(900, t);
    fl.frequency.exponentialRampToValueAtTime(260, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.008);
    g.gain.setTargetAtTime(0.0001, t + dur * 0.7, 0.05);
    fl.connect(g).connect(this.master);
    for (const [type, mult, gain] of [["sawtooth", 1, 0.5], ["sine", 0.5, 0.9]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f * mult;
      const og = ctx.createGain();
      og.gain.value = gain;
      o.connect(og).connect(fl);
      o.start(t);
      o.stop(t + dur + 0.3);
    }
  }

  // ------------------------------------------------------------ Acompañamiento
  setKey(pc, minor) {
    this.keyPc = pc;
    this.minor = minor;
  }

  setTempo(bpm) {
    this.tempo = bpm;
  }

  setRhythm(key) {
    this.rhythm = RHYTHMS[key] ?? RHYTHMS.none;
    this.#updateTimer();
  }

  setTransport(on) {
    this.transport = on;
    this.#updateTimer();
  }

  /** Vuelve a empezar el compás desde el primer tiempo (al iniciar una canción). */
  restart() {
    this.step = 0;
    this.nextTime = this.now + 0.12;
  }

  #updateTimer() {
    const run = this.transport || this.rhythm !== RHYTHMS.none;
    if (run && !this.timer) {
      this.restart();
      this.timer = setInterval(() => this.#schedule(), 25);
    } else if (!run && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  #schedule() {
    const spb = 60 / this.tempo / 4;
    while (this.nextTime < this.now + 0.12) {
      this.#playStep(this.step, this.nextTime, spb);
      this.nextTime += spb;
      this.step++;
    }
  }

  #playStep(i, t, spb) {
    const r = this.rhythm;
    const s = i % this.stepsPerBar;
    const bar = Math.floor(i / this.stepsPerBar);
    this.stepCount++;
    if (r === RHYTHMS.none) {
      // sin batería
    } else if (r.click) {
      if (s % 4 === 0) this.drum("click", s === 0 ? 1 : 0.5, t);
    } else {
      for (const k of ["kick", "snare", "tomL", "hhc", "clap"]) if (r[k]?.includes(s)) this.drum(k, k === "hhc" ? (s % 4 === 0 ? 0.55 : 0.35) : 0.85, t);
      if (r.shaker?.includes(s)) this.drum("shaker", s % 4 === 2 ? 0.8 : 0.35, t);
      // progresión de cuatro compases: I–V–vi–IV (mayor) o i–VI–III–VII (menor)
      const prog = this.minor ? [0, 8, 3, 10] : [0, 7, 9, 5];
      const root = this.bassRoot ? this.bassRoot() : 36 + this.keyPc + prog[bar % 4];
      if (root != null) for (const [st, iv] of r.bass ?? []) if (st === s) this.bass(root + iv, t, spb * 1.7);
    }
    this.onSchedule?.(i, s, bar, t, spb);
    if (this.onStep) {
      const delay = Math.max(0, (t - this.now) * 1000);
      setTimeout(() => this.onStep(s, bar), delay);
    }
  }
}
