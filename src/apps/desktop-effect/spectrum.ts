// The native analyzer sends 16 log-spaced bands from 60 Hz to 12 kHz.
export interface LightFrame {
  time: number;
  levels: number[];
  flux: number[];
  bass: number;
  tones: number[];
  air: number;
  attack: number;
  bassAttack: number;
  airAttack: number;
  toneAttacks: number[];
  origin: number;
}

const level = (bands: readonly number[], i: number) =>
  Math.max(0, Math.min(1, ((bands[i] ?? 0) - 8) / 247));

/** The eight midrange bands feed six overlapping voices. */
function melodicBands(levels: number[], tones = new Array<number>(6)) {
  for (let i = 0; i < 5; i++) tones[i] = 0.65 * levels[4 + i]! + 0.35 * levels[5 + i]!;
  tones[5] = 0.25 * levels[9]! + 0.38 * levels[10]! + 0.37 * levels[11]!;
  return tones;
}

/** Spectral flux keeps a quiet attack audible next to a sustained note in another band. */
export function analyzeLight(
  bands: readonly number[],
  previous: readonly number[],
  time: number,
): LightFrame {
  const levels = Array.from({ length: 16 }, (_, i) => level(bands, i));
  let total = 0;
  let centroid = 0;
  let peak = 0;
  const flux = levels.map((value, i) => {
    const rise = Math.max(0, value - level(previous, i) - 0.012);
    const impact = Math.min(1, rise * (1.6 + 0.62 / (0.12 + value)) * Math.sqrt(value));
    total += impact;
    centroid += impact * i;
    peak = Math.max(peak, impact);
    return impact;
  });
  return {
    time,
    levels,
    flux,
    bass: Math.max(...levels.slice(0, 4)),
    tones: melodicBands(levels),
    air: Math.max(...levels.slice(12)),
    attack: Math.min(1, peak + 0.09 * (total - peak)),
    bassAttack: Math.max(...flux.slice(0, 4)),
    airAttack: Math.max(...flux.slice(12)),
    toneAttacks: melodicBands(flux),
    origin: total ? 0.07 + (0.86 * centroid) / (15 * total) : 0.5,
  };
}

/** Project each original bin before combining it into bass, treble and the six folds. */
export function attenuateLight(frame: LightFrame, output: LightFrame, gain: (band: number) => number) {
  const { levels, flux } = output;
  for (let i = 0; i < 16; i++) {
    const remaining = gain(i);
    flux[i] = frame.flux[i]! * remaining;
    levels[i] = frame.levels[i]! * remaining;
  }
  output.bass = Math.max(levels[0]!, levels[1]!, levels[2]!, levels[3]!);
  output.air = Math.max(levels[12]!, levels[13]!, levels[14]!, levels[15]!);
  output.bassAttack = Math.max(flux[0]!, flux[1]!, flux[2]!, flux[3]!);
  output.airAttack = Math.max(flux[12]!, flux[13]!, flux[14]!, flux[15]!);
  melodicBands(levels, output.tones);
  melodicBands(flux, output.toneAttacks);
  return output;
}
