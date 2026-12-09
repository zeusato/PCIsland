import { readLightPalette } from './light';
import type { Color, LightPalette } from './risingField';
import { analyzeLight } from './spectrum';
import { createBandRelease } from './bandRelease';
import { createVisualTempo } from './tempo';

type Style = 'ripples' | 'stardust';
type Emission = {
  born: number; life: number; root: number; rise: number; size: number;
  strength: number; material: number; bend: number;
  band: number; loss: number;
};

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const phase = (index: number, step: number) => (index * step) % 1;
const mix = (a: Color, b: Color, t: number): Color => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

// Bake broad scattering, a narrow crest and a broken inner reflection into one sprite.
// The Gaussian profiles approach zero on both sides of each crest, including its ends.
function rippleStamp(color: Color, pearl: Color, variant: number) {
  const stamp = document.createElement('canvas');
  stamp.width = 448;
  stamp.height = 128;
  const ctx = stamp.getContext('2d')!;
  const pixels = ctx.createImageData(stamp.width, stamp.height);
  const glint = mix(color, pearl, 0.74);
  for (let x = 0; x < stamp.width; x++) {
    const u = (2 * (x + 0.5)) / stamp.width - 1;
    const wave = Math.sin(4 * u + 1.7 * variant);
    const envelope = (1 - u * u) ** 1.5;
    const grazing = 0.34 + 0.66 * Math.cos(2.9 * u + 0.63 * variant) ** 4;
    const crest = stamp.height * (0.16 + 0.58 * u * u + 0.065 * wave + 0.047 * u * variant);
    const echo = 5 + 5 * (0.5 + 0.5 * wave) + 2 * (1 - u * u);
    const width = 1.3 + 0.9 * grazing;
    for (let y = Math.max(0, Math.floor(crest - 25)); y < Math.min(stamp.height, crest + 30); y++) {
      const d = y + 0.5 - crest;
      const edge = Math.exp(-((d / width) ** 2));
      const inner = Math.exp(-(((d - echo) / 1.9) ** 2)) * grazing * 0.31;
      const scatter = 0.27 * Math.exp(-(((d - 2.3) / 7) ** 2)) + 0.09 * Math.exp(-((d / 13) ** 2));
      const reflection = (0.52 + 0.34 * grazing) * edge + inner;
      const light = reflection + scatter;
      const weight = reflection / Math.max(0.001, light);
      const offset = 4 * (y * stamp.width + x);
      for (let k = 0; k < 3; k++) {
        pixels.data[offset + k] = color[k]! + (glint[k]! - color[k]!) * weight;
      }
      pixels.data[offset + 3] = 255 * clamp(light * envelope);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return stamp;
}

function starStamp(color: Color, pearl: Color, glint: boolean) {
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 48;
  const ctx = stamp.getContext('2d')!;
  const gradient = ctx.createRadialGradient(24, 24, 0, 24, 24, 24);
  gradient.addColorStop(0, `rgba(${pearl},0.98)`);
  gradient.addColorStop(0.10, `rgba(${pearl},0.93)`);
  gradient.addColorStop(0.21, `rgba(${color},0.59)`);
  gradient.addColorStop(0.39, `rgba(${color},0.14)`);
  gradient.addColorStop(0.72, `rgba(${color},0.025)`);
  gradient.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 48, 48);
  if (glint) {
    ctx.translate(24, 24);
    ctx.rotate(0.13);
    for (const [width, height] of [[4, 37], [24, 2.5]] as const) {
      ctx.save();
      ctx.scale(width, height);
      const ray = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.5);
      ray.addColorStop(0, `rgba(${pearl},0.73)`);
      ray.addColorStop(0.32, `rgba(${pearl},0.35)`);
      ray.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = ray;
      ctx.fillRect(-0.5, -0.5, 1, 1);
      ctx.restore();
    }
  }
  return stamp;
}

export function createTaskbarAccents(canvas: HTMLCanvasElement, style: Style) {
  const ctx = canvas.getContext('2d');
  const waves = style === 'ripples';
  const marks: Emission[] = [];
  const release = createBandRelease();
  const tempo = createVisualTempo();
  let stamps: HTMLCanvasElement[] = [];
  let palette: LightPalette;
  let colors: Color[] = [];
  let previous: readonly number[] = [];
  let serial = 0;
  let lastPacket = -Infinity;
  let lastBirth = -Infinity;
  let lastAccent = -Infinity;
  let carry = 0;
  let scheduled = 0;
  let lastPaint = -Infinity;
  let reduced = false;

  function refreshPalette() {
    palette = readLightPalette(canvas);
    colors = [
      mix(palette.jade, palette.pearl, 0.18),
      mix(palette.violet, palette.jade, 0.25),
      mix(palette.accent, palette.pearl, 0.50),
      mix(palette.pearl, palette.jade, 0.15),
    ];
    stamps = [];
  }
  refreshPalette();

  function clear() {
    if (scheduled) cancelAnimationFrame(scheduled);
    scheduled = 0;
    marks.length = 0;
    release.reset();
    tempo.reset();
    previous = [];
    carry = 0;
    lastAccent = lastBirth = lastPaint = lastPacket = -Infinity;
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  }

  function render(stamp: number) {
    scheduled = 0;
    const now = stamp / 1000;
    release.advance(now);
    for (let i = marks.length - 1; i >= 0; i--) {
      const m = marks[i]!;
      if (now - m.born >= m.life || release.gain(m.band, m.loss) < 0.008) marks.splice(i, 1);
    }
    if (!ctx || document.hidden) return clear();
    if (!marks.length) {
      // A soft held note can have long gaps between emissions. Keep its fractional
      // credit and spectral history so the next audio packet is not a fresh onset.
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    scheduled = requestAnimationFrame(render);
    if (stamp - lastPaint < (reduced ? 100 : 1000 / 30) - 1) return;
    lastPaint = stamp;
    const scale = Math.min(window.devicePixelRatio || 1, 1920 / Math.max(1, canvas.clientWidth), 1200 / Math.max(1, canvas.clientHeight));
    const w = Math.max(1, Math.round(canvas.clientWidth * scale));
    const h = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.clearRect(0, 0, w, h);
    const unit = Math.min(w, h);
    for (const mark of marks) {
      const age = clamp((now - mark.born) / mark.life);
      const progress = age * (1.45 - 0.45 * age);
      const rise = h * (reduced ? Math.min(0.08, 0.20 * mark.rise) : mark.rise) * progress;
      const x = w * mark.root + unit * mark.bend * progress * progress;
      const y = h - rise;
      const fade = Math.min(1, age * (waves ? 13 : 23) + 0.08) * (1 - age) ** 0.93;
      ctx.globalAlpha = fade * mark.strength * release.gain(mark.band, mark.loss) * (reduced ? 0.62 : 1);
      const material = mark.material;
      const sprite = stamps[material] ??= waves
        ? rippleStamp(colors[material]!, palette.pearl, material)
        : starStamp(colors[material]!, palette.pearl, material === 3);
      if (waves) {
        const width = unit * mark.size * (0.12 + 0.88 * Math.sqrt(age));
        const height = Math.max(4 * scale, rise * 0.62);
        ctx.drawImage(sprite, x - width / 2, y - height * 0.14, width, height);
      } else {
        const radius = Math.max(2.5 * scale, unit * mark.size) * (0.7 + 0.3 * (1 - age));
        const tail = Math.min(rise, radius * (1.15 + 2.8 * (1 - age)));
        if (!reduced && tail > 2 * scale) {
          const gradient = ctx.createLinearGradient(0, y, 0, y + tail);
          gradient.addColorStop(0, `rgba(${colors[material]},0.52)`);
          gradient.addColorStop(0.38, `rgba(${colors[material]},0.18)`);
          gradient.addColorStop(1, `rgba(${colors[material]},0)`);
          const tipX = x - 2 * mark.bend * unit * progress * tail / Math.max(1, h * mark.rise);
          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.moveTo(x - 0.14 * radius, y);
          ctx.quadraticCurveTo(x, y + 0.6 * tail, tipX, y + tail);
          ctx.quadraticCurveTo(x + 0.06 * radius, y + 0.6 * tail, x + 0.14 * radius, y);
          ctx.fill();
        }
        ctx.drawImage(sprite, x - radius, y - radius, 2 * radius, 2 * radius);
      }
    }
    ctx.globalAlpha = 1;
  }

  function receive(bands: number[]) {
    if (!ctx || document.hidden) return;
    const now = performance.now() / 1000;
    const gap = now - lastPacket;
    const frame = analyzeLight(bands, gap < 0.2 ? previous : [], now);
    const speed = tempo.observe(frame.attack, now);
    release.observe(frame.levels, now);
    previous = bands;
    const mids = Math.max(...frame.tones);
    const energy = Math.max(frame.bass, mids, frame.air);
    const elapsed = Math.min(0.12, Math.max(0, gap));
    lastPacket = now;
    if (energy < 0.018) return;
    // Continuous emissions never consume the refractory period for a new beat.
    const attack = now - lastAccent > (reduced ? 0.24 : 0.084) && frame.attack > 0.10;
    const impulse = attack ? frame.attack : 0;
    if (attack) lastAccent = now;
    const first = !Number.isFinite(lastBirth);
    const rate = waves
      ? 2.8 * Math.max(mids, 0.84 * frame.bass, 0.62 * frame.air) ** 1.15
      : 2.4 * frame.bass + 9 * mids + 24 * frame.air ** 1.3;
    carry += elapsed * rate * (reduced ? 0.42 : 1);
    let count = Math.floor(carry);
    carry -= count;
    if (first || attack) {
      const burst = waves || reduced ? 1 : 2 + Math.round(7 * impulse + 4 * frame.airAttack);
      count = Math.max(count, burst);
    }
    count = Math.min(count, (waves ? 15 : 128) - marks.length);
    if (count > 0) lastBirth = now;
    const notes = attack ? frame.flux : frame.levels;
    const weights = notes.map((v, i) => v * v * (waves ? 1.45 - i / 16 : 0.5 + i / 12));
    const total = weights.reduce((sum, w) => sum + w, 0);
    for (let i = 0; i < count; i++) {
      const index = ++serial;
      const position = phase(index, 0.618034);
      const depth = phase(index, 0.754878);
      const tint = phase(index, 0.414214);
      // Pick a real emitting bin. A separate note in the same register cannot keep this mark lit.
      let ticket = phase(index, 0.56984) * total, band = 0;
      while (band < 15 && ticket >= weights[band]!) ticket -= weights[band++]!;
      const anchor = 0.10 + 0.80 * band / 15;
      const material = band >= 12 ? (tint < 0.55 ? 3 : 1) : band < 4 ? (tint < 0.6 ? 2 : 0) : (tint < 0.5 ? 0 : 1);
      marks.push({
        born: now,
        band, loss: release.losses[band]!,
        life: (waves ? 0.95 + depth * 0.65 + 0.22 * impulse : 1.1 + depth * 1.4) / speed,
        root: clamp(anchor + (position - 0.5) * (attack ? 0.18 : 0.32)),
        rise: waves
          ? 0.06 + depth * 0.12 + 0.14 * frame.bass + 0.11 * mids + 0.23 * impulse
          : 0.05 + depth * 0.13 + 0.14 * frame.air + 0.07 * mids + 0.25 * impulse,
        size: waves
          ? 0.21 + depth * 0.28 + 0.32 * frame.bass + 0.16 * mids + 0.18 * impulse
          : 0.0036 + 0.0053 * depth ** 2 + 0.0025 * frame.bass + 0.002 * impulse,
        strength: clamp(0.10 + 0.62 * energy + 0.10 * depth + 0.55 * impulse),
        material,
        bend: waves ? 0 : (tint - 0.5) * 0.052,
      });
    }
    if (marks.length && !scheduled) scheduled = requestAnimationFrame(render);
  }

  return { receive, clear, refreshPalette, setReduced: (value: boolean) => { reduced = value; } };
}
