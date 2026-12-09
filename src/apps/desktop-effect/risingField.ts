import type { LightFrame } from './spectrum';

export type Color = [number, number, number];
export interface LightPalette {
  violet: Color;
  jade: Color;
  pearl: Color;
  accent: Color;
}

export const TRAVEL_SECONDS = 2.2;

// Asymmetric spacing leaves room where the edges of adjacent sheets turn towards one another.
const FOLDS = [
  { root: 0.055, lean: 0.18, phase: 0.8, breadth: 0.04, depth: 0.81, hue: 0.67 },
  { root: 0.216, lean: -0.035, phase: 4.5, breadth: 0.029, depth: 1.14, hue: 0.95 },
  { root: 0.336, lean: 0.24, phase: 2.5, breadth: 0.047, depth: 0.92, hue: 0.3 },
  { root: 0.591, lean: -0.18, phase: 0.4, breadth: 0.044, depth: 1.16, hue: 0.1 },
  { root: 0.706, lean: 0.19, phase: 3.8, breadth: 0.032, depth: 0.74, hue: 0.81 },
  { root: 0.927, lean: -0.19, phase: 5.7, breadth: 0.055, depth: 1.05, hue: 0.47 },
];

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => {
  const x = clamp(v);
  return x * x * (3 - 2 * x);
};
const mix = (a: number, b: number, weight: number) => a + (b - a) * weight;

// At 3.25 Gaussian widths the omitted tail is below 1/100 of an alpha code.
const PROFILE_SCALE = 384;
const profile = Float32Array.from({ length: 3.25 * PROFILE_SCALE + 2 }, (_, i) =>
  Math.exp(-((i / PROFILE_SCALE) ** 2)),
);

function addGaussian(
  row: Float32Array,
  center: number,
  radius: number,
  energy: number,
  red: number,
  green: number,
  blue: number,
) {
  const start = Math.max(0, Math.ceil(center - radius * 3.25));
  const end = Math.min(row.length / 4, Math.floor(center + radius * 3.25) + 1);
  const step = PROFILE_SCALE / radius;
  let u = (start - center) * step;
  for (let x = start * 4; x < end * 4; x += 4, u += step) {
    const amount = profile[Math.floor(Math.abs(u))]! * energy;
    row[x] = row[x]! + amount * red;
    row[x + 1] = row[x + 1]! + amount * green;
    row[x + 2] = row[x + 2]! + amount * blue;
    row[x + 3] = row[x + 3]! + amount;
  }
}

/** Each cross-section of a fold shows what its frequency region emitted at the taskbar earlier. */
export function paintRisingField(
  bitmap: ImageData,
  row: Float32Array,
  history: readonly LightFrame[],
  now: number,
  reduced: boolean,
  palette: LightPalette,
) {
  const { width, height, data } = bitmap;
  data.fill(0);
  const motion = reduced ? 0.16 : 1;
  const rows = Math.min(height, Math.ceil(height * motion * 0.84));
  const cursor = FOLDS.map(() => history.length - 1);
  for (let y = 0; y < rows; y++) {
    const rise = y / (height * motion);
    row.fill(0);
    let illuminated = false;
    for (let i = 0; i < FOLDS.length; i++) {
      const fold = FOLDS[i]!;
      const emitted = now - (rise * TRAVEL_SECONDS) / fold.depth;
      // Integrate sample *duration* under a smooth aperture, rather than assigning one
      // packet to a scanline. This also works at 15 Hz and across a device dropout.
      const span = 0.14 + 0.20 * rise;
      const end = emitted + 0.027;
      const start = end - span;
      let sample = cursor[i]!;
      while (sample >= 0 && history[sample]!.time - 0.065 > end) sample--;
      cursor[i] = sample;
      let bass = 0,
        air = 0,
        hit = 0,
        tone = 0;
      for (let j = sample; j >= 0; j--) {
        const f = history[j]!;
        if (f.time + 0.065 <= start) break;
        const older = history[j - 1],
          newer = history[j + 1];
        const from = f.time - Math.min(0.065, older ? (f.time - older.time) / 2 : 0.018);
        const to = f.time + Math.min(0.065, newer ? (newer.time - f.time) / 2 : 0.065);
        const weight = ease((to - start) / span) - ease((from - start) / span);
        bass += f.bass * weight;
        air += f.air * weight;
        tone += f.tones[i]! * weight;
        // An attack travels as a separate soft crest. Averaging its height into
        // the longer fabric envelope removes short kicks between held notes.
        const age = emitted - f.time;
        const duration = age < 0 ? 0.040 + rise * 0.025 : 0.105 + rise * 0.10;
        const crest = 1 - ease(Math.abs(age) / duration);
        const localAttack = Math.max(
          f.toneAttacks[i]!,
          f.bassAttack * (0.34 + 0.48 * fold.hue),
          f.airAttack * (0.72 - 0.44 * fold.hue),
        );
        hit = Math.max(hit, crest * localAttack);
      }
      const strength = tone * 0.83 + bass * (0.16 + 0.29 * fold.hue) + air * 0.19 + 1.05 * hit;
      const reach = fold.depth * (0.09 + 0.28 * Math.sqrt(tone) + 0.11 * bass + 0.075 * air + 0.22 * hit);
      const energy =
        strength * Math.exp(-1.8 * (rise / reach) ** 2) * (1 - ease((rise - 0.62) / 0.21));
      if (energy < 0.0008) continue;
      illuminated = true;
      const phase = fold.phase + emitted * (reduced ? 0 : 0.27);
      const turn = Math.sin(phase + 8 * rise) - Math.sin(phase);
      const twist = Math.sin(phase * 1.14 + 12 * rise);
      const center =
        width * (fold.root + rise * fold.lean + turn * 0.062 + rise * tone * 0.026 * twist);
      const breadth = width * fold.breadth * (0.75 + 0.42 * bass + rise * 2.6 + 0.34 * hit);
      const edge = 0.84 * twist;
      const parting = edge + 0.57 * Math.sin(8.5 * rise - phase * 0.72);
      const bodyHue = clamp(fold.hue + 0.17 * twist);
      const warmth = clamp((fold.hue - 0.64) * 2.0 + hit * 0.24);
      const r = mix(mix(palette.violet[0], palette.jade[0], bodyHue), palette.accent[0], warmth);
      const g = mix(mix(palette.violet[1], palette.jade[1], bodyHue), palette.accent[1], warmth);
      const bColor = mix(
        mix(palette.violet[2], palette.jade[2], bodyHue),
        palette.accent[2],
        warmth,
      );
      // Broad transmission and two turning facets have separate widths; their tips dissolve into the air.
      addGaussian(row, center, breadth * 1.4, energy * 0.17, r, g, bColor);
      addGaussian(
        row,
        center - breadth * 0.32 * twist,
        breadth * 0.73,
        energy * 0.36,
        r,
        g,
        bColor,
      );
      addGaussian(
        row,
        center + breadth * edge,
        breadth * (0.17 + 0.1 * Math.abs(twist)),
        energy * (0.24 + 0.3 * air + 0.19 * hit),
        mix(r, palette.pearl[0], 0.37),
        mix(g, palette.pearl[1], 0.37),
        mix(bColor, palette.pearl[2], 0.37),
      );
      addGaussian(
        row,
        center + breadth * parting,
        breadth * (0.09 + 0.05 * Math.abs(twist)),
        energy * (0.095 + 0.15 * tone),
        palette.pearl[0],
        palette.pearl[1],
        palette.pearl[2],
      );
    }
    if (!illuminated) continue;
    const offset = 4 * width * (height - 1 - y);
    for (let x = 0; x < 4 * width; x += 4) {
      const density = row[x + 3]!;
      const exposure = density * (reduced ? 0.84 : 1.55);
      const alpha = Math.round((224 * exposure) / (1 + exposure));
      if (!alpha) continue;
      const at = offset + x;
      // ImageData takes straight RGBA. Convert only once, after every source has contributed color * density.
      data[at] = row[x]! / density;
      data[at + 1] = row[x + 1]! / density;
      data[at + 2] = row[x + 2]! / density;
      data[at + 3] = alpha;
    }
  }
}
