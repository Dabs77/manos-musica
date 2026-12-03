// 🎸 Acordes y canciones: una mano elige el acorde con los dedos, la otra rasguea (o rasgueo automático).
import { SONGS, GESTURES, parseSheet, transpose, guitarVoicing, padVoicing, keyPalette, songPalette } from "./chords.js";
import { NOTE_NAMES, hueOf } from "./music.js";

const STABLE_FRAMES = 3; // cuadros seguidos con el mismo gesto para cambiar de acorde
const HOLD_TO_ADVANCE = 0.35; // práctica: segundos sosteniendo el acorde correcto
const PATTERNS = { 4: ["D", null, "D", "U", null, "U", "D", "U"], 3: ["D", null, "D", "U", "D", "U"] };

const $ = (s) => document.querySelector(s);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Número de dedos estirados (1–5), 6 para 🤙 y 0 para el puño. */
export function countFingers(h) {
  const c = h.curls;
  const ext = [c[0] < 46, c[1] < 70, c[2] < 70, c[3] < 70, c[4] < 70];
  if (ext[0] && ext[4] && !ext[1] && !ext[2] && !ext[3]) return 6;
  return ext.filter(Boolean).length;
}

export function createChordMode(env) {
  const { S, save } = env;
  S.strum ??= "auto";
  S.songId ??= "estrellita";
  S.transpose ??= 0;
  S.songPlay ??= "practice";
  S.lefty ??= false;

  const C = {
    song: null,
    segments: [],
    steps: [], // práctica: segmentos agrupados cuando se repite el acorde
    palette: [],
    meter: 4,
    chord: null,
    num: 0,
    cand: -1,
    candCount: 0,
    lastChordHand: 0,
    keyNum: null,
    running: false,
    pos: 0, // índice del segmento actual
    stepPos: 0,
    hold: 0,
    beats: 0,
    hits: 0,
    countIn: 0,
    autoRhythm: false,
    notesOn: [],
    strum: { dir: 0, vy: 0, y: null, t: 0 },
    vib: Array(6).fill(0),
    roles: { chord: null, strum: null },
    flash: 0,
  };
  const audio = () => env.audio();

  // ------------------------------------------------------------ Canción
  function loadSong() {
    const song = SONGS.find((s) => s.id === S.songId) ?? SONGS[0];
    C.song = song;
    stopSong();
    if (song.free) {
      C.segments = [];
      C.palette = keyPalette(((S.transpose % 12) + 12) % 12);
      C.meter = env.rhythmMeter();
    } else {
      const { segments, errors } = parseSheet(song.custom ? (S.customSheet ?? song.sheet) : song.sheet, song.meter);
      if (errors.length) env.toast("⚠️ " + errors.slice(0, 2).join(" · "), 5000);
      C.segments = segments.map((s) => ({ ...s, chord: transpose(s.chord, S.transpose) }));
      C.palette = songPalette(C.segments);
      if (C.palette.length > 6) env.toast(`⚠️ La canción tiene ${C.palette.length} acordes distintos; con gestos solo se pueden usar 6.`, 6000);
      C.meter = song.meter ?? 4;
      C.steps = [];
      C.segments.forEach((s, i) => {
        const last = C.steps.at(-1);
        if (last && last.chord.name === s.chord.name) last.segs.push(i);
        else C.steps.push({ chord: s.chord, segs: [i] });
      });
    }
    const a = audio();
    if (a) {
      a.stepsPerBar = C.meter * 4;
      a.warmGuitar(C.palette.slice(0, 6).flatMap(guitarVoicing));
    }
    C.chord = C.num ? C.palette[C.num - 1] ?? null : null;
    renderPanel();
  }

  function startSong() {
    if (!C.segments.length) return;
    const a = audio();
    C.running = true;
    C.pos = 0;
    C.stepPos = 0;
    C.hold = 0;
    C.beats = 0;
    C.hits = 0;
    if (S.songPlay === "rhythm") {
      if (S.rhythm === "none" && C.song.rhythm && C.song.rhythm !== "none") {
        env.setRhythm(C.song.rhythm);
        C.autoRhythm = true;
      }
      S.tempo = C.song.tempo ?? S.tempo;
      env.syncTempo();
      a.stepsPerBar = C.meter * 4;
      a.setTransport(true);
      a.restart();
      C.countIn = C.meter * 4; // un compás de cuenta regresiva
      C.startStep = 0;
    }
    env.log({ type: "song-start", song: C.song.id, play: S.songPlay });
    renderPanel();
  }

  function stopSong(finished = false) {
    if (!C.running) return;
    C.running = false;
    C.countdown = null;
    if (C.autoRhythm) {
      env.setRhythm("none");
      C.autoRhythm = false;
    }
    updateTransport();
    if (finished) {
      const pct = C.beats ? Math.round((C.hits / C.beats) * 100) : null;
      env.log({ type: "song-end", song: C.song.id, score: pct });
      env.toast(pct === null ? "🎉 ¡Terminaste la canción!" : `🎉 ¡Terminaste! Acertaste el ${pct}% de los tiempos${pct >= 90 ? " 🏆" : pct >= 70 ? " 👏" : ""}`, 6000);
      C.lastScore = pct;
    }
    renderPanel();
  }

  function updateTransport() {
    const a = audio();
    if (a) a.setTransport(S.mode === "chords" && (S.strum === "auto" || (C.running && S.songPlay === "rhythm")));
  }

  // ------------------------------------------------------------ Sonido
  function soundKey() {
    return S.sound.chords ?? "guitar";
  }

  function releasePads(t) {
    for (const h of C.notesOn) h.off(t);
    C.notesOn = [];
  }

  function playChord(dir, vel, t) {
    const a = audio();
    if (!a || !C.chord) return;
    t ??= a.now;
    if (soundKey() === "guitar") a.strum(guitarVoicing(C.chord), dir, vel, t);
    else {
      releasePads(t);
      C.notesOn = padVoicing(C.chord).map((m, i) => a.noteOn(m, vel * 0.8, soundKey(), t + i * 0.012 * (dir > 0 ? 1 : 0)));
    }
    const delay = Math.max(0, (t - a.now) * 1000);
    setTimeout(() => {
      C.vib = C.vib.map((v, i) => Math.max(v, vel * (dir > 0 || i >= 2 ? 1 : 0)));
      C.flash = 1;
    }, delay);
    env.log({ type: "strum", dir, chord: C.chord.name, vel: +vel.toFixed(2) });
  }

  function setChord(num) {
    const chord = num ? C.palette[num - 1] ?? null : null;
    if (num === C.num && chord?.name === C.chord?.name) return;
    C.num = num;
    const prev = C.chord;
    C.chord = chord;
    const a = audio();
    if (!chord) {
      a?.mute();
      releasePads();
    } else if (S.strum === "change") {
      playChord(1, 0.8);
    } else if (prev) {
      releasePads(); // los sonidos sostenidos no deben quedar con el acorde anterior
    }
    env.log({ type: "chord", num, chord: chord?.name ?? null });
    highlightLegend();
  }

  // ------------------------------------------------------------ Reloj (rasgueo automático y karaoke)
  function onSchedule(i, s, bar, t, spb) {
    if (S.mode !== "chords") return;
    const a = audio();
    // rasgueo automático en corcheas
    if (S.strum === "auto" && C.chord && s % 2 === 0 && !(C.running && S.songPlay === "rhythm" && i < C.countIn)) {
      const p = PATTERNS[C.meter] ?? PATTERNS[4];
      const sym = p[(s / 2) % p.length];
      if (sym) playChord(sym === "D" ? 1 : -1, sym === "D" ? (s === 0 ? 0.9 : 0.7) : 0.5, t);
    }
    if (!(C.running && S.songPlay === "rhythm") || s % 4) return;
    const delay = Math.max(0, (t - a.now) * 1000);
    const rel = i - C.countIn;
    if (rel < 0) {
      a.drum("click", rel === -C.countIn ? 1 : 0.6, t);
      const n = -rel / 4;
      setTimeout(() => (C.countdown = n), delay);
      return;
    }
    const beat = rel / 4;
    let acc = 0;
    const idx = C.segments.findIndex((sg) => (acc += sg.beats) > beat);
    setTimeout(() => {
      C.countdown = null;
      if (idx < 0) return stopSong(true);
      if (idx !== C.pos) {
        C.pos = idx;
        renderSheet();
      }
    }, delay);
    if (idx >= 0) {
      // se califica un poco después del tiempo, para dar margen al cambio de acorde
      setTimeout(() => {
        if (!C.running) return;
        C.beats++;
        if (C.chord?.name === C.segments[idx].chord.name) C.hits++;
        renderScore();
      }, delay + 250);
    }
  }

  // ------------------------------------------------------------ Manos
  function update(hands, fresh, t, dt) {
    const sorted = [...hands].sort((a, b) => a.palm.x - b.palm.x);
    const chordHand = sorted.length ? (S.lefty ? sorted.at(-1) : sorted[0]) : null;
    const strumHand = sorted.length >= 2 ? (S.lefty ? sorted[0] : sorted.at(-1)) : null;
    C.roles = { chord: chordHand, strum: strumHand };

    if (fresh) {
      if (C.keyNum !== null) {
        // el teclado manda mientras haya una tecla apretada
      } else if (chordHand) {
        C.lastChordHand = t;
        const n = countFingers(chordHand);
        if (n === C.cand) C.candCount++;
        else {
          C.cand = n;
          C.candCount = 1;
        }
        if (C.candCount >= STABLE_FRAMES) setChord(n);
      } else if (t - C.lastChordHand > 0.6 && C.num) setChord(0);

      // rasgueo con la otra mano
      if (S.strum === "hand" && strumHand) {
        const P = strumHand.P;
        const y = (P[0].y + P[5].y + P[9].y + P[13].y + P[17].y) / 5;
        const st = C.strum;
        if (st.y !== null) {
          const vy = (y - st.y) / strumHand.dt;
          st.vy = st.vy * 0.3 + vy * 0.7;
          const T = strumHand.size * 4.5;
          const vel = clamp(Math.abs(st.vy) / (strumHand.size * 22) + 0.35, 0.4, 1);
          if (st.vy > T && st.dir !== 1) {
            st.dir = 1;
            playChord(1, vel);
          } else if (st.vy < -T && st.dir !== -1) {
            st.dir = -1;
            playChord(-1, vel);
          }
        }
        st.y = y;
      } else C.strum.y = null;
    }

    // práctica: avanza cuando sostienes el acorde correcto
    if (C.running && S.songPlay === "practice") {
      const step = C.steps[C.stepPos];
      if (C.chord && step && C.chord.name === step.chord.name) C.hold += dt;
      else C.hold = 0;
      if (step && C.hold >= HOLD_TO_ADVANCE && !step.done) {
        step.done = true;
        env.log({ type: "advance", step: C.stepPos, chord: step.chord.name });
        env.burst(env.dims().W * 0.36, env.dims().TOP + 70, hueOf(step.chord.root), 22, 300);
        C.stepPos++;
        C.hold = 0;
        if (C.stepPos >= C.steps.length) stopSong(true);
        else {
          C.pos = C.steps[C.stepPos].segs[0];
          renderSheet();
          renderScore();
        }
      }
    }
  }

  // ------------------------------------------------------------ Dibujo
  function expected() {
    if (!C.running) return null;
    if (S.songPlay === "practice") return { now: C.steps[C.stepPos]?.chord, next: C.steps[C.stepPos + 1]?.chord };
    const now = C.segments[C.pos]?.chord;
    const next = C.segments.slice(C.pos + 1).find((s) => s.chord.name !== now?.name)?.chord;
    return { now, next };
  }

  function draw(ctx, dt, t) {
    const { W, H, TOP } = env.dims();
    const right = W - (W > 900 ? 350 : 0);
    C.flash = Math.max(0, C.flash - dt * 3);

    // cuerdas
    const x0 = right * 0.5;
    const x1 = right - 30;
    const yTop = TOP + (H - TOP) * 0.42;
    const gap = Math.min(26, (H - TOP) * 0.06);
    for (let i = 0; i < 6; i++) {
      C.vib[i] = Math.max(0, C.vib[i] - dt * 2.2);
      const y = yTop + (5 - i) * gap;
      const amp = C.vib[i] * 7;
      ctx.strokeStyle = `rgba(255, 236, 200, ${0.25 + C.vib[i] * 0.6})`;
      ctx.lineWidth = 1.2 + (5 - i) * 0.45;
      ctx.beginPath();
      for (let x = x0; x <= x1; x += 6) {
        const k = (x - x0) / (x1 - x0);
        const yy = y + Math.sin(k * Math.PI) * Math.sin(t * 90 + i) * amp;
        x === x0 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.font = "12px system-ui";
    ctx.textAlign = "center";
    const strumLabel = { auto: "🔁 rasgueo automático", hand: "↕️ rasguea aquí con la otra mano", change: "🎯 suena al cambiar de acorde" }[S.strum];
    ctx.fillText(strumLabel, (x0 + x1) / 2, yTop + 6 * gap + 6);

    // acorde actual (grande) y lo que pide la canción
    const ex = expected();
    const cx = right * 0.36;
    const cy = TOP + 70;
    const ok = ex?.now && C.chord?.name === ex.now.name;
    ctx.textAlign = "center";
    if (C.countdown) {
      ctx.fillStyle = "#fff";
      ctx.font = "800 96px system-ui";
      ctx.fillText(String(C.countdown), right / 2, H / 2);
    }
    if (ex?.now) {
      ctx.font = "600 14px system-ui";
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.fillText("Toca ahora", cx, cy - 34);
      ctx.font = "800 54px system-ui";
      ctx.fillStyle = ok ? "#5cffa1" : "#fff";
      ctx.fillText(ex.now.name, cx, cy + 18);
      const gi = C.palette.findIndex((c) => c.name === ex.now.name);
      ctx.font = "600 18px system-ui";
      ctx.fillText(gi >= 0 ? `${GESTURES[gi]} ${gi + 1}` : "", cx, cy + 46);
      if (S.songPlay === "practice" && C.hold > 0) {
        ctx.strokeStyle = "#5cffa1";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(cx, cy, 64, -Math.PI / 2, -Math.PI / 2 + (C.hold / HOLD_TO_ADVANCE) * Math.PI * 2);
        ctx.stroke();
      }
      if (ex.next) {
        ctx.font = "600 14px system-ui";
        ctx.fillStyle = "rgba(255,255,255,0.6)";
        const ni = C.palette.findIndex((c) => c.name === ex.next.name);
        ctx.fillText(`luego: ${ex.next.name} ${ni >= 0 ? GESTURES[ni] : ""}`, cx + 150, cy + 18);
      }
    }

    // mano de los acordes
    const h = C.roles.chord;
    if (h) {
      const hue = C.chord ? hueOf(C.chord.root) : 0;
      const r = 70 + C.flash * 12;
      ctx.save();
      ctx.strokeStyle = C.chord ? `hsla(${hue}, 90%, 62%, 0.9)` : "rgba(255,255,255,0.35)";
      ctx.lineWidth = 4;
      ctx.shadowColor = `hsl(${hue}, 90%, 60%)`;
      ctx.shadowBlur = C.chord ? 18 + C.flash * 20 : 0;
      ctx.beginPath();
      ctx.arc(h.palm.x, h.palm.y - 20, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.font = "800 30px system-ui";
      ctx.fillText(C.chord ? C.chord.name : C.num === 0 ? "✊ silencio" : "—", h.palm.x, h.palm.y - r - 34);
      ctx.font = "600 15px system-ui";
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.fillText(C.num ? `${GESTURES[C.num - 1]} ${C.num}` : "", h.palm.x, h.palm.y - r - 12);
    }
    const sh = C.roles.strum;
    if (sh && S.strum === "hand") {
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.font = "700 26px system-ui";
      ctx.textAlign = "center";
      ctx.fillText(C.strum.dir > 0 ? "⬇" : C.strum.dir < 0 ? "⬆" : "↕", sh.palm.x, sh.palm.y - 60);
    }
  }

  // ------------------------------------------------------------ Panel
  function renderPanel() {
    const sel = $("#songSel");
    if (!sel.options.length) sel.innerHTML = SONGS.map((s) => `<option value="${s.id}">${s.title}</option>`).join("");
    sel.value = C.song?.id ?? S.songId;
    $("#editSong").style.display = C.song?.custom ? "" : "none";
    $("#songNote").textContent = C.song?.free
      ? `Toca libre con los acordes de ${NOTE_NAMES[((S.transpose % 12) + 12) % 12]} mayor.`
      : C.song?.note ?? "";
    document.querySelectorAll("#playMode button").forEach((b) => b.classList.toggle("active", b.dataset.play === S.songPlay));
    $("#playMode").style.display = C.song?.free ? "none" : "";
    $("#songGo").style.display = C.song?.free ? "none" : "";
    $("#songGo").textContent = C.running ? "⏹ Parar" : "▶ Empezar";
    $("#trVal").textContent = S.transpose > 0 ? `+${S.transpose}` : String(S.transpose);
    $("#legend").innerHTML = C.palette
      .slice(0, 6)
      .map((c, i) => `<div class="chip" data-n="${i + 1}" style="--h:${hueOf(c.root)}"><span>${GESTURES[i]}</span><b>${c.name}</b><small>${i + 1}</small></div>`)
      .join("");
    highlightLegend();
    renderSheet();
    renderScore();
  }

  function highlightLegend() {
    document.querySelectorAll("#legend .chip").forEach((el) => el.classList.toggle("on", Number(el.dataset.n) === C.num && !!C.chord));
  }

  function renderSheet() {
    const box = $("#sheet");
    if (C.song?.free) {
      box.innerHTML = `<p class="muted">Muestra 1 a 5 dedos (o 🤙 para el 6) con una mano para elegir el acorde. Ponle un <b>Ritmo</b> arriba y toca la canción que quieras.<br><br>Para seguir una canción con letra, elígela arriba o escribe la tuya en <b>✏️ Mi canción</b>.</p>`;
      return;
    }
    let html = "";
    let line = -1;
    C.segments.forEach((s, i) => {
      if (s.line !== line) {
        if (line !== -1) html += "</div>";
        html += '<div class="line">';
        line = s.line;
      }
      const state = !C.running ? "" : i < C.pos ? "done" : i === C.pos ? "now" : "";
      html += `<span class="seg ${state}" data-i="${i}"><b style="--h:${hueOf(s.chord.root)}">${s.chord.name}</b><i>${s.lyric.trim() || "&nbsp;"}</i></span>`;
    });
    box.innerHTML = html + "</div>";
    const now = box.querySelector(".seg.now");
    if (now) box.scrollTop = now.offsetTop - box.offsetTop - box.clientHeight / 2 + 20;
  }

  function renderScore() {
    const el = $("#score");
    if (C.running && S.songPlay === "rhythm") el.textContent = C.beats ? `🎯 ${Math.round((C.hits / C.beats) * 100)}% de los tiempos con el acorde correcto` : "Prepárate…";
    else if (C.running) el.textContent = `Acorde ${C.stepPos + 1} de ${C.steps.length}: sostén el acorde que se pide para avanzar`;
    else if (C.lastScore != null) el.textContent = `Último puntaje: ${C.lastScore}%`;
    else el.textContent = C.song?.free ? "" : "Pulsa ▶ Empezar (o Enter)";
  }

  function setupPanel() {
    $("#songSel").addEventListener("change", (e) => {
      S.songId = e.target.value;
      save();
      loadSong();
    });
    document.querySelectorAll("#playMode button").forEach((b) =>
      b.addEventListener("click", () => {
        stopSong();
        S.songPlay = b.dataset.play;
        save();
        renderPanel();
      }),
    );
    $("#songGo").addEventListener("click", () => (C.running ? stopSong() : startSong()));
    for (const [id, d] of [["#trDown", -1], ["#trUp", 1]])
      $(id).addEventListener("click", () => {
        S.transpose = clamp(S.transpose + d, -11, 11);
        save();
        loadSong();
      });
    $("#editSong").addEventListener("click", () => {
      $("#editorText").value = S.customSheet ?? SONGS.find((s) => s.custom).sheet;
      $("#editor").showModal();
    });
    $("#editorSave").addEventListener("click", () => {
      S.customSheet = $("#editorText").value;
      save();
      $("#editor").close();
      loadSong();
    });
    $("#editorCancel").addEventListener("click", () => $("#editor").close());
    $("#legend").addEventListener("click", (e) => {
      const chip = e.target.closest(".chip");
      if (!chip) return;
      setChord(Number(chip.dataset.n));
      if (S.strum !== "change") playChord(1, 0.8);
    });
    $("#strumMode").value = S.strum;
    $("#strumMode").addEventListener("change", (e) => {
      S.strum = e.target.value;
      save();
      updateTransport();
    });
    $("#lefty").checked = S.lefty;
    $("#lefty").addEventListener("change", (e) => {
      S.lefty = e.target.checked;
      save();
    });
  }

  // ------------------------------------------------------------ Teclado
  function onKey(e, down) {
    const k = e.key;
    if (/^[0-6]$/.test(k)) {
      if (down) {
        C.keyNum = Number(k);
        setChord(C.keyNum);
        if (S.strum === "hand") playChord(1, 0.8);
      } else if (C.keyNum === Number(k)) C.keyNum = null;
      return true;
    }
    if (down && (k === "ArrowDown" || k === "ArrowUp")) {
      e.preventDefault();
      playChord(k === "ArrowDown" ? 1 : -1, 0.8);
      return true;
    }
    if (down && k === "Enter") {
      C.running ? stopSong() : startSong();
      return true;
    }
    return false;
  }

  return {
    C,
    setup: setupPanel,
    enter() {
      const a = audio();
      if (a) a.bassRoot = () => (C.chord ? 36 + C.chord.root : null);
      loadSong();
      updateTransport();
    },
    exit() {
      stopSong();
      setChord(0);
      const a = audio();
      if (a) {
        a.bassRoot = null;
        a.stepsPerBar = 16;
        a.setTransport(false);
      }
    },
    onAudioReady() {
      const a = audio();
      a.bassRoot = () => (S.mode === "chords" && C.chord ? 36 + C.chord.root : null);
      a.stepsPerBar = S.mode === "chords" ? C.meter * 4 : 16;
      a.warmGuitar(C.palette.slice(0, 6).flatMap(guitarVoicing));
      updateTransport();
    },
    /** El ritmo cambió: en modo libre el compás lo define el ritmo. */
    syncMeter() {
      if (C.song?.free) C.meter = env.rhythmMeter();
      const a = audio();
      if (a && S.mode === "chords") a.stepsPerBar = C.meter * 4;
    },
    update,
    draw,
    onSchedule,
    onKey,
    startSong,
    stopSong,
    loadSong,
    hint: () =>
      ({
        auto: "Una mano elige el acorde: muestra 1–5 dedos o 🤙 (6) · ✊ silencio · el rasgueo es automático al tempo · teclado: 1–6 y Enter",
        hand: "Una mano elige el acorde (1–5 dedos o 🤙) · la otra rasguea moviéndose arriba y abajo · ✊ silencio · teclado: 1–6, ↓ ↑ y Enter",
        change: "Una mano elige el acorde (1–5 dedos o 🤙): suena cada vez que cambias · ✊ silencio · teclado: 1–6 y Enter",
      })[S.strum],
  };
}
