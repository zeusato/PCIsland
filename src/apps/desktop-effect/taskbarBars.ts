import { readLightPalette } from './light';
import type { Color, LightPalette } from './risingField';

// Four subdivisions retain every one of the 16 measured frequency peaks.
const BANDS = 16;
const SUBDIVISIONS = 4;
const COLUMNS = (BANDS - 1) * SUBDIVISIONS + 1;
const TAIL_MS = 950;
const GRAVITY = 4.8; // Full-scale column heights per second squared.
const TILE = 48,
  STEM = 192;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
};
const gauss = (u: number) => Math.exp(-u * u);

function columnColor(palette: LightPalette, x: number): Color {
  const [from, to, t] =
    x < 0.29
      ? ([palette.accent, palette.pearl, x / 0.29] as const)
      : x < 0.57
        ? ([palette.pearl, palette.jade, (x - 0.29) / 0.28] as const)
        : ([palette.jade, palette.violet, (x - 0.57) / 0.43] as const);
  return [0, 1, 2].map((k) => from[k]! + (to[k]! - from[k]!) * t) as Color;
}

// The feathered stem and its bead occupy separate strips in a single texture.
// Shade once per palette; a playing frame only stretches the existing images.
function makeTextures(palette: LightPalette) {
  const atlas = document.createElement('canvas');
  atlas.width = COLUMNS * TILE;
  atlas.height = STEM + TILE;
  const ctx = atlas.getContext('2d');
  if (!ctx) return;
  const image = ctx.createImageData(atlas.width, atlas.height);
  const colors = Array.from({ length: COLUMNS }, (_, i) => columnColor(palette, i / (COLUMNS - 1)));
  for (let y = 0; y < atlas.height; y++) {
    for (let x = 0; x < TILE; x++) {
      const u = (2 * (x + 0.5)) / TILE - 1;
      let opacity: number, gleam: number;
      if (y < STEM) {
        const v = (y + 0.5) / STEM;
        const shoulder = Math.sqrt(1 - Math.max(0, 1 - v / 0.042) ** 2);
        const radius = (0.46 + 0.21 * smooth(v)) * shoulder;
        const interior = smooth((radius + 0.033 - Math.abs(u)) / 0.095);
        const facet = gauss((u + 0.52 * radius) / 0.17) * (1 - 0.53 * v);
        const side = gauss((Math.abs(u) - 0.84 * radius) / 0.08);
        gleam = 0.12 + 0.39 * facet + 0.17 * side;
        opacity = interior * (0.07 + 0.21 * (1 - v) ** 1.5 + 0.15 * facet + 0.1 * side);
        opacity += 0.047 * gauss(u / 0.66) * smooth(v / 0.055) * (1 - 0.39 * v);
      } else {
        const v = (2 * (y - STEM + 0.5)) / TILE - 1;
        const r = Math.hypot(u, v);
        const core = smooth((0.47 - r) / 0.18);
        const glint = gauss((u + 0.13) / 0.155) * gauss((v + 0.16) / 0.14);
        gleam = 0.13 + 0.54 * core + 0.31 * glint;
        opacity = core * (0.66 + 0.17 * glint) + 0.18 * gauss(r / 0.49);
      }
      for (let i = 0; i < COLUMNS; i++) {
        const color = colors[i]!;
        const offset = 4 * (y * atlas.width + i * TILE + x);
        for (let c = 0; c < 3; c++)
          image.data[offset + c] = color[c]! + (palette.pearl[c]! - color[c]!) * gleam;
        image.data[offset + 3] = 255 * opacity;
      }
    }
  }
  ctx.putImageData(image, 0, 0);
  return atlas;
}

export function createTaskbarBars(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  const targets = new Float32Array(BANDS);
  const crests = new Float32Array(BANDS);
  const bodies = new Float64Array(COLUMNS);
  const beads = new Float64Array(COLUMNS);
  const speeds = new Float64Array(COLUMNS);
  let atlas: HTMLCanvasElement | undefined;
  let pending = 0;
  let lastPaint = -Infinity;
  let lastSound = -Infinity;
  let lastPacket = -Infinity;
  let reduced = false;

  function refreshPalette() {
    atlas = undefined;
  }

  function clear() {
    if (pending) cancelAnimationFrame(pending);
    pending = 0;
    lastPaint = lastSound = lastPacket = -Infinity;
    for (const state of [targets, crests, bodies, beads, speeds]) state.fill(0);
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  }

  function paint(stamp: number) {
    pending = 0;
    if (!ctx || document.hidden || stamp - lastSound >= TAIL_MS) return clear();
    pending = requestAnimationFrame(paint);
    const interval = reduced ? 100 : 1000 / 60;
    if (stamp - lastPaint < interval - 1) return;
    const dt = (Number.isFinite(lastPaint) ? stamp - lastPaint : interval) / 1000;
    lastPaint = stamp;
    const scale = Math.min(
      window.devicePixelRatio || 1,
      1920 / Math.max(1, canvas.clientWidth),
      1440 / Math.max(1, canvas.clientHeight),
    );
    const width = Math.max(1, Math.round(canvas.clientWidth * scale));
    const height = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    atlas ??= makeTextures(readLightPalette(canvas));
    if (!atlas) return clear();
    const pitch = width / COLUMNS;
    const size = Math.min(pitch * 0.62, height * 0.028);
    const maxHeight = height * 0.31;
    const dirty = Math.ceil(maxHeight + 2 * size);
    ctx.clearRect(0, height - dirty, width, dirty);
    const fresh = stamp - lastPacket < 135;
    const tail = smooth((TAIL_MS - (stamp - lastSound)) / 180);
    for (let column = 0; column < COLUMNS; column++) {
      const band = Math.floor(column / SUBDIVISIONS);
      const neighbor = Math.min(BANDS - 1, band + 1);
      const from = Math.max(targets[band]!, crests[band]!);
      const to = Math.max(targets[neighbor]!, crests[neighbor]!);
      const blend = smooth((column % SUBDIVISIONS) / SUBDIVISIONS);
      const target = fresh ? from + (to - from) * blend : 0;
      const old = bodies[column]!;
      const response = target > old ? (reduced ? 0.12 : 0.014) : reduced ? 0.18 : 0.064;
      const body = target + (old - target) * Math.exp(-dt / response);
      bodies[column] = body;

      // A gently receding note carries the bead. A fast retreat leaves it
      // unsupported until it falls back to the body or a new note catches it.
      let bead = body;
      let speed = speeds[column]!;
      if (!reduced && (speed > 0 || (old - target > 0.046 && old - body > 0.48 * dt))) {
        bead = beads[column]! - speed * dt - 0.5 * GRAVITY * dt * dt;
        speed += GRAVITY * dt;
        if (bead <= body) {
          bead = body;
          speed = 0;
        }
      } else {
        speed = 0;
      }
      speeds[column] = speed;
      beads[column] = bead;
      const x = pitch * (column + 0.5);
      const bodyHeight = body * maxHeight * (reduced ? 0.52 : 1);
      if (bodyHeight > 0.55) {
        ctx.globalAlpha = tail * (reduced ? 0.61 : 0.94) * smooth(bodyHeight / 4);
        ctx.drawImage(
          atlas,
          column * TILE,
          0,
          TILE,
          STEM,
          x - pitch / 2,
          height - bodyHeight,
          pitch,
          bodyHeight,
        );
      }
      if (!reduced && bead * maxHeight > 1) {
        const stretch = 1 + Math.min(0.2, speed * 0.09);
        const beadSize = size * (0.77 + 0.23 * Math.sqrt(bead));
        const beadY = height - maxHeight * bead - beadSize * 0.38;
        ctx.globalAlpha = tail * smooth((bead * maxHeight) / 8);
        ctx.drawImage(
          atlas,
          column * TILE,
          STEM,
          TILE,
          TILE,
          x - beadSize / 2,
          beadY - (beadSize * stretch) / 2,
          beadSize,
          beadSize * stretch,
        );
      }
    }
    crests.fill(0);
    ctx.globalAlpha = 1;
  }

  function receive(bands: number[]) {
    if (!ctx || document.hidden) return;
    const now = performance.now();
    let audible = false;
    for (let i = 0; i < BANDS; i++) {
      const sample = bands[i];
      const level = Number.isFinite(sample) ? clamp(((sample ?? 0) - 3) / 252) : 0;
      targets[i] = level;
      crests[i] = Math.max(crests[i]!, level);
      if (level > 0) audible = true;
    }
    lastPacket = now;
    if (audible) lastSound = now;
    if (!pending && now - lastSound < TAIL_MS) pending = requestAnimationFrame(paint);
  }

  return {
    receive,
    clear,
    refreshPalette,
    setReduced(value: boolean) {
      reduced = value;
    },
  };
}
