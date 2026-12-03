// Acordes: lectura de nombres ("Do", "Lam", "Sol7", "F#m", "Bb"…), voicings y cancionero.
import { NOTE_NAMES } from "./music.js";

const FLAT_NAMES = ["Do", "Reb", "Re", "Mib", "Mi", "Fa", "Solb", "Sol", "Lab", "La", "Sib", "Si"];
const nameOf = (root, suffix, flat) => (flat ? FLAT_NAMES : NOTE_NAMES)[root] + suffix;

const LATIN = { do: 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11 };
const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const QUALITIES = [
  // [sufijos aceptados, intervalos, sufijo que se muestra]
  [["", "M", "maj"], [0, 4, 7], ""],
  [["m", "min", "-"], [0, 3, 7], "m"],
  [["7"], [0, 4, 7, 10], "7"],
  [["m7", "min7", "-7"], [0, 3, 7, 10], "m7"],
  [["maj7", "7M", "M7", "Δ"], [0, 4, 7, 11], "maj7"],
  [["dim", "°", "o"], [0, 3, 6], "dim"],
  [["dim7", "°7", "o7"], [0, 3, 6, 9], "dim7"],
  [["m7b5", "ø"], [0, 3, 6, 10], "m7b5"],
  [["sus4", "sus"], [0, 5, 7], "sus4"],
  [["sus2"], [0, 2, 7], "sus2"],
  [["aug", "+"], [0, 4, 8], "aug"],
  [["6"], [0, 4, 7, 9], "6"],
  [["m6"], [0, 3, 7, 9], "m6"],
  [["9"], [0, 4, 7, 10, 14], "9"],
  [["add9"], [0, 4, 7, 14], "add9"],
];

/** Lee un nombre de acorde. Devuelve { root (0–11), intervals, suffix, name } o null. */
export function parseChord(text) {
  const s = text.trim().replace("♯", "#").replace("♭", "b");
  let m = s.match(/^(do|re|mi|fa|sol|la|si)([#b]?)(.*)$/i);
  let root;
  if (m) root = LATIN[m[1].toLowerCase()];
  else {
    m = s.match(/^([A-G])([#b]?)(.*)$/);
    if (!m) return null;
    root = LETTER[m[1]];
  }
  root = (root + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + 12) % 12;
  const rest = m[3].trim();
  const q = QUALITIES.find(([names]) => names.includes(rest));
  if (!q) return null;
  const flat = m[2] === "b";
  return { root, intervals: q[1], suffix: q[2], flat, name: nameOf(root, q[2], flat) };
}

export function transpose(chord, semis) {
  const root = (((chord.root + semis) % 12) + 12) % 12;
  return { ...chord, root, name: nameOf(root, chord.suffix, chord.flat) };
}

/** Notas MIDI de un rasgueo de guitarra (6 cuerdas, de grave a agudo). */
export function guitarVoicing(chord) {
  const r = 40 + ((chord.root - 4 + 12) % 12); // bajo entre Mi2 y Re#3
  const iv = chord.intervals;
  const third = iv[1];
  const fifth = iv[2] ?? 7;
  const ext = iv.find((x, i) => i >= 3 && x <= 12); // séptima o sexta
  // como un acorde abierto de guitarra: bajo, quinta, octava, tercera, quinta, octava
  const notes = ext !== undefined ? [0, fifth, ext, 12 + third, 12 + fifth, 12 + ext] : [0, fifth, 12, 12 + third, 12 + fifth, 24];
  if (iv.includes(14)) notes[2] = 14; // novena
  return [...new Set(notes)].sort((a, b) => a - b).map((n) => r + n);
}

/** Voicing cerrado para piano, órgano o cuerdas: bajo + acorde en la octava central. */
export function padVoicing(chord) {
  const base = 48 + chord.root;
  return [base - 12, ...chord.intervals.map((i) => base + i)];
}

// ---------------------------------------------------------------- Canciones
// Formato: [Acorde] o [Acorde:tiempos] seguido de la letra que se canta con ese acorde.
// Sin ":tiempos" el acorde dura un compás. Cada línea del texto es una línea de la canción.
export const SONGS = [
  {
    id: "libre",
    title: "🎸 Libre (acordes de la tonalidad)",
    free: true,
  },
  {
    id: "estrellita",
    title: "Estrellita, ¿dónde estás?",
    note: "Canción infantil tradicional",
    meter: 4,
    tempo: 92,
    rhythm: "pop",
    sheet: `[Do]Estrellita, [Fa:2]¿dónde [Do:2]estás?
[Fa:2]Me pre[Do:2]gunto [Sol:2]qué se[Do:2]rás.
[Do:2]En el [Fa:2]cielo [Do:2]y en el [Sol:2]mar,
[Do:2]un dia[Fa:2]mante [Do:2]de ver[Sol:2]dad.
[Do]Estrellita, [Fa:2]¿dónde [Do:2]estás?
[Fa:2]Me pre[Do:2]gunto [Sol:2]qué se[Do:2]rás.`,
  },
  {
    id: "cumple",
    title: "Cumpleaños feliz",
    note: "Tradicional · compás de 3/4",
    meter: 3,
    tempo: 110,
    rhythm: "vals",
    sheet: `[Do]Cumpleaños [Sol]feliz,
[Sol]te deseamos [Do]a ti,
[Do]cumpleaños, [Fa]querido amigo,
[Do:2]cumpleaños fe[Sol:1]liz[Do]…`,
  },
  {
    id: "pollitos",
    title: "Los pollitos dicen",
    note: "Canción infantil tradicional",
    meter: 4,
    tempo: 104,
    rhythm: "pop",
    sheet: `[Do]Los pollitos dicen [Sol7]pío, pío, pío,
[Sol7]cuando tienen hambre, [Do]cuando tienen frío.
[Do]La gallina busca [Sol7]el maíz y el trigo,
[Sol7]les da la comida [Do]y les presta abrigo.`,
  },
  {
    id: "cucaracha",
    title: "La cucaracha",
    note: "Canción popular tradicional",
    meter: 4,
    tempo: 120,
    rhythm: "cumbia",
    sheet: `[Do:8]La cucaracha, la cucaracha,
[Sol7:8]ya no puede caminar,
[Sol7:8]porque no tiene, porque le falta
[Do:8]las dos patitas de atrás.`,
  },
  {
    id: "alegria",
    title: "Himno de la alegría (melodía)",
    note: "Beethoven, 9.ª sinfonía · la letra muestra la melodía",
    meter: 4,
    tempo: 100,
    rhythm: "pop",
    sheet: `[Do]Mi Mi Fa Sol [Sol]Sol Fa Mi Re
[Do]Do Do Re Mi [Sol]Mi… Re Re
[Do]Mi Mi Fa Sol [Sol]Sol Fa Mi Re
[Do]Do Do Re Mi [Sol:2]Re… Do [Do:2]Do`,
  },
  {
    id: "canon",
    title: "Canon de Pachelbel (progresión)",
    note: "Instrumental · 5 acordes, ideal para practicar",
    meter: 4,
    tempo: 76,
    rhythm: "none",
    sheet: `[Re:2]♪ [La:2]♪ [Sim:2]♪ [Fa#m:2]♪
[Sol:2]♪ [Re:2]♪ [Sol:2]♪ [La:2]♪
[Re:2]♪ [La:2]♪ [Sim:2]♪ [Fa#m:2]♪
[Sol:2]♪ [Re:2]♪ [Sol:2]♪ [La:2]♪ [Re]♪`,
  },
  {
    id: "pop4",
    title: "Los 4 acordes del pop (I–V–vi–IV)",
    note: "La progresión de cientos de canciones: canta encima la que quieras",
    meter: 4,
    tempo: 100,
    rhythm: "pop",
    sheet: `[Do]♪ [Sol]♪ [Lam]♪ [Fa]♪
[Do]♪ [Sol]♪ [Lam]♪ [Fa]♪
[Do]♪ [Sol]♪ [Lam]♪ [Fa]♪ [Do]♪`,
  },
  {
    id: "blues",
    title: "Blues de 12 compases en La",
    note: "La base del blues y del rock and roll",
    meter: 4,
    tempo: 104,
    rhythm: "rock",
    sheet: `[La7]♪ [La7]♪ [La7]♪ [La7]♪
[Re7]♪ [Re7]♪ [La7]♪ [La7]♪
[Mi7]♪ [Re7]♪ [La7]♪ [Mi7]♪ [La7]♪`,
  },
  {
    id: "mia",
    title: "✏️ Mi canción",
    custom: true,
    meter: 4,
    tempo: 96,
    rhythm: "pop",
    sheet: `[Do]Escribe aquí la [Sol]letra de tu canción
[Lam]y pon cada acorde [Fa]entre corchetes.
[Do:2]Un número indica [Sol:2]cuántos tiempos dura.`,
  },
];

/**
 * Convierte el texto de una canción en segmentos { chord, beats, lyric, line }.
 * Devuelve { segments, errors }.
 */
export function parseSheet(sheet, meter = 4) {
  const segments = [];
  const errors = [];
  sheet.split("\n").forEach((rawLine, line) => {
    const re = /\[([^\]:]+)(?::(\d+(?:\.\d+)?))?\]([^[]*)/g;
    const before = rawLine.split("[")[0];
    let m;
    let first = true;
    while ((m = re.exec(rawLine))) {
      const chord = parseChord(m[1]);
      if (!chord) {
        errors.push(`No entiendo el acorde "${m[1]}" (línea ${line + 1})`);
        continue;
      }
      segments.push({ chord, beats: m[2] ? Number(m[2]) : meter, lyric: (first ? before : "") + m[3], line });
      first = false;
    }
  });
  return { segments, errors };
}

/** Acordes de la tonalidad para tocar libre: los 6 más usados, en orden de uso. */
export function keyPalette(keyPc) {
  // I, IV, V, vi, ii, iii
  return [
    [0, ""],
    [5, ""],
    [7, ""],
    [9, "m"],
    [2, "m"],
    [4, "m"],
  ].map(([iv, q]) => parseChord(NOTE_NAMES[(keyPc + iv) % 12] + q));
}

/** Acordes distintos de una canción, en orden de aparición (máximo 6 gestos). */
export function songPalette(segments) {
  const seen = [];
  for (const s of segments) if (!seen.some((c) => c.name === s.chord.name)) seen.push(s.chord);
  return seen;
}

export const GESTURES = ["☝️", "✌️", "3", "4", "🖐", "🤙"];
