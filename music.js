// Teoría musical básica: notas, escalas y grados.

export const NOTE_NAMES = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"];

export const SCALES = {
  pentatonica: { label: "Pentatónica mayor", steps: [0, 2, 4, 7, 9] },
  pentaMenor: { label: "Pentatónica menor", steps: [0, 3, 5, 7, 10] },
  mayor: { label: "Mayor", steps: [0, 2, 4, 5, 7, 9, 11] },
  menor: { label: "Menor", steps: [0, 2, 3, 5, 7, 8, 10] },
  blues: { label: "Blues", steps: [0, 3, 5, 6, 7, 10] },
  cromatica: { label: "Cromática", steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
};

export const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

export const noteName = (m, octave = true) => {
  const r = Math.round(m);
  return NOTE_NAMES[((r % 12) + 12) % 12] + (octave ? Math.floor(r / 12) - 1 : "");
};

/** Grado `deg` (0 = tónica, puede pasar de octava) de la escala a partir de la nota MIDI `root`. */
export function degreeToMidi(root, steps, deg) {
  const n = steps.length;
  const o = Math.floor(deg / n);
  return root + 12 * o + steps[((deg % n) + n) % n];
}

/** Acorde de tres notas construido sobre el grado, usando solo notas de la escala. */
export const triad = (root, steps, deg) => [deg, deg + 2, deg + 4].map((d) => degreeToMidi(root, steps, d));

/** ¿La escala tiene tercera menor? (para elegir la progresión del acompañamiento) */
export const isMinor = (steps) => steps.includes(3) && !steps.includes(4);

export const hueOf = (m) => (((Math.round(m) % 12) + 12) % 12) * 30;
