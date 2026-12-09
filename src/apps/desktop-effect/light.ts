import { analyzeLight, attenuateLight, type LightFrame } from './spectrum';
import { createBandRelease } from './bandRelease';
import { createVisualTempo } from './tempo';
import { paintRisingField, TRAVEL_SECONDS, type Color, type LightPalette } from './risingField';

const FRAME_INTERVAL = 1000 / 30;
const DUST_LIFETIME = 1.6;
type Mote = { time: number; x: number; drift: number; speed: number; power: number; band: number; loss: number };

function color(element: Element, name: string): Color {
  const hex = getComputedStyle(element).getPropertyValue(name).trim();
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Color;
}

export function readLightPalette(canvas: HTMLCanvasElement): LightPalette {
  return {
    violet: color(canvas, '--c-light-violet'),
    jade: color(canvas, '--c-light-jade'),
    pearl: color(canvas, '--c-light-pearl'),
    accent: color(canvas, '--c-accent-bright'),
  };
}

export function createRisingLight(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  const history: {frame: LightFrame; output: LightFrame; losses: Float64Array}[] = [];
  const release = createBandRelease();
  const tempo = createVisualTempo();
  let rate = 1, motionTime = 0, lastPacket = -Infinity;
  const dust: Mote[] = [];
  let previous: readonly number[] = [];
  let bitmap: ImageData | undefined;
  let row = new Float32Array(0);
  let lastPaint = -Infinity;
  let lastDust = -10;
  let dustIndex = 0;
  let lastEnergy = -10;
  let scheduled = 0;
  let reduced = false;
  let palette: LightPalette;
  function refreshPalette() {
    palette = readLightPalette(canvas);
  }
  refreshPalette();

  function clear(resetTempo = true) {
    if (scheduled) cancelAnimationFrame(scheduled);
    scheduled = 0;
    history.length = dust.length = 0;
    previous = [];
    lastEnergy = lastDust = -10;
    lastPaint = -Infinity;
    release.reset();
    if (resetTempo) {
      tempo.reset();
      lastPacket = -Infinity;
      rate = 1;
    }
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  }

  function render(stamp: number) {
    scheduled = 0;
    const time = stamp / 1000;
    if (!ctx || document.hidden) return clear();
    if (time - lastEnergy > 0.38) return clear(false);
    scheduled = requestAnimationFrame(render);
    if (stamp - lastPaint < FRAME_INTERVAL - 1) return;
    lastPaint = stamp;
    const scale = Math.min(
      1,
      512 / Math.max(1, canvas.clientWidth),
      384 / Math.max(1, canvas.clientHeight),
    );
    const width = Math.max(1, Math.round(canvas.clientWidth * scale));
    const height = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (!bitmap || bitmap.width !== width || bitmap.height !== height) {
      canvas.width = width;
      canvas.height = height;
      bitmap = ctx.createImageData(width, height);
      row = new Float32Array(width * 4);
    }
    release.advance(time);
    const shown = history.map(({frame, output, losses}) =>
      attenuateLight(frame, output, i => release.gain(i, losses[i]!)));
    paintRisingField(bitmap, row, shown, motionTime + Math.max(0, time - lastPacket) * rate, reduced, palette);
    ctx.putImageData(bitmap, 0, 0);
    while (dust.length && time - dust[0]!.time > DUST_LIFETIME) dust.shift();
    if (reduced) return;
    for (const mote of dust) {
      const age = time - mote.time;
      const fade = Math.sin(Math.PI * Math.min(1, age / DUST_LIFETIME)) ** 2 * release.gain(mote.band, mote.loss);
      const x = width * (mote.x + mote.drift * age * age);
      const y = height * (1 - age * mote.speed);
      const radius = Math.max(0.65, height * (0.0016 + 0.0022 * mote.power));
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, `rgba(${palette.pearl},${0.56 * fade * mote.power})`);
      glow.addColorStop(1, `rgba(${palette.pearl},0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
    }
  }

  function receive(bands: number[]) {
    if (document.hidden || !ctx) return;
    const time = performance.now() / 1000;
    const gap = time - lastPacket;
    motionTime = Number.isFinite(lastPacket) ? motionTime + gap * rate : time;
    const frame = analyzeLight(bands, gap < 0.2 ? previous : [], motionTime);
    rate = tempo.observe(frame.attack, time);
    release.observe(frame.levels, time);
    lastPacket = time;
    previous = bands;
    if (Math.max(frame.bass, frame.air, ...frame.tones) > 0.015) lastEnergy = time;
    if (time - lastEnergy > 0.38) return;
    while (history.length && motionTime - history[0]!.frame.time > TRAVEL_SECONDS + 0.5) history.shift();
    const output = { ...frame, levels: frame.levels.slice(), flux: frame.flux.slice(),
      tones: frame.tones.slice(), toneAttacks: frame.toneAttacks.slice() };
    history.push({frame, output, losses: release.losses.slice()});
    const sparkle = frame.airAttack;
    const dustInterval = sparkle > 0.15 ? 0.055 : 0.45 - 0.25 * frame.air;
    if (!reduced && frame.air > 0.07 && time - lastDust > dustInterval) {
      const seed = (++dustIndex * 0.61803399) % 1;
      const band = 12 + frame.levels.slice(12).indexOf(frame.air);
      dust.push({
        time,
        band, loss: release.losses[band]!,
        x: seed,
        speed: rate * (0.1 + 0.10 * ((dustIndex * 0.3817) % 1) + 0.19 * sparkle),
        drift: 0.017 * Math.sin(dustIndex * 2.4),
        power: Math.min(1, 0.55 * frame.air + 0.85 * sparkle),
      });
      lastDust = time;
    }
    if (!scheduled) scheduled = requestAnimationFrame(render);
  }

  return {
    receive,
    clear,
    refreshPalette,
    setReduced: (value: boolean) => {
      reduced = value;
    },
  };
}
