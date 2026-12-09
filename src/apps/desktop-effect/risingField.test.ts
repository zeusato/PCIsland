import { expect, it } from 'vitest';
import { paintRisingField } from './risingField';
import { analyzeLight } from './spectrum';

const palette = {
  violet: [164, 149, 224],
  jade: [133, 219, 201],
  pearl: [255, 240, 218],
  accent: [255, 159, 67],
} satisfies Parameters<typeof paintRisingField>[5];

function renderSustain(fps: number) {
  const bands = Array.from({ length: 16 }, (_, i) => 70 + i * 8);
  const frames = Array.from({ length: 3 * fps + 1 }, (_, n) => analyzeLight(bands, bands, n / fps));
  const width = 320,
    height = 192;
  const bitmap = { width, height, data: new Uint8ClampedArray(width * height * 4) } as ImageData;
  paintRisingField(bitmap, new Float32Array(width * 4), frames, 3, false, palette);
  return bitmap;
}

it('has colored feathered edges wherever alpha is visible, including overlapping folds', () => {
  const { data } = renderSustain(30);
  let feather = 0,
    body = 0,
    clear = 0,
    darkest = 255,
    maxAlpha = 0;
  for (let p = 0; p < data.length; p += 4) {
    const alpha = data[p + 3]!;
    if (!alpha) {
      clear++;
      continue;
    }
    maxAlpha = Math.max(maxAlpha, alpha);
    if (alpha <= 6) feather++;
    if (alpha >= 30) body++;
    darkest = Math.min(darkest, data[p]!, data[p + 1]!, data[p + 2]!);
  }
  // A black edge caused by accumulating opacity without RGB violates this color floor.
  expect(darkest).toBeGreaterThanOrEqual(67);
  expect(Math.min(feather, body, clear)).toBeGreaterThan(150);
  expect(maxAlpha).toBeLessThan(200);
});

it('keeps a sustained light field continuous across FFT packet boundaries', () => {
  const slow = renderSustain(15).data;
  const fast = renderSustain(60).data;
  let worst = 0;
  for (let p = 3; p < slow.length; p += 4) worst = Math.max(worst, Math.abs(slow[p]! - fast[p]!));
  expect(worst).toBeLessThanOrEqual(1);
});

it('shows a short attack at the foot immediately over an already lit sustained fold', () => {
  const held = Array<number>(16).fill(75);
  const frames = Array.from({ length: 61 }, (_, n) => analyzeLight(held, held, n / 30));
  const width = 240, height = 144;
  const bitmap = { width, height, data: new Uint8ClampedArray(width * height * 4) } as ImageData;
  const row = new Float32Array(width * 4);
  function footBrightness() {
    paintRisingField(bitmap, row, frames, 2, false, palette);
    let sum = 0;
    for (let p = (height - 2) * width * 4 + 3; p < bitmap.data.length; p += 4) sum += bitmap.data[p]!;
    return sum / (2 * width);
  }
  const sustained = footBrightness();
  const chord = [...held];
  chord[0] = chord[1] = chord[14] = 160;
  frames[60] = analyzeLight(chord, held, 2);
  expect(footBrightness()).toBeGreaterThan(1.6 * sustained);
});
