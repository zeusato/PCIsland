import { afterEach, expect, it, vi } from 'vitest';
import { createTaskbarBars } from './taskbarBars';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function scene(reduced = false) {
  const canvas = document.createElement('canvas');
  Object.defineProperties(canvas, { clientWidth: { value: 1220 }, clientHeight: { value: 600 } });
  for (const [name, value] of Object.entries({
    '--c-accent-bright': '#ed9b63',
    '--c-light-pearl': '#f1e5d1',
    '--c-light-jade': '#83ccac',
    '--c-light-violet': '#ada3df',
  }))
    canvas.style.setProperty(name, value);
  let now = 1000;
  let pending: FrameRequestCallback | undefined;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    pending = cb;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    pending = undefined;
  });
  const drawn: { col: number; bead: boolean; height: number; floor: number }[] = [];
  const ctx = {
    clearRect: vi.fn(),
    globalAlpha: 1,
    createImageData: (width: number, height: number) => ({
      width,
      height,
      data: new Uint8ClampedArray(4 * width * height),
    }),
    putImageData: vi.fn(),
    drawImage: (
      _image: Element,
      sx: number,
      sy: number,
      sw: number,
      _sh: number,
      _x: number,
      y: number,
      _w: number,
      h: number,
    ) => {
      drawn.push({
        col: sx / sw,
        bead: sy > 0,
        height: sy > 0 ? 600 - (y + h / 2) : h,
        floor: y + h,
      });
    },
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => ctx as unknown as CanvasRenderingContext2D,
  );
  const bars = createTaskbarBars(canvas);
  bars.setReduced(reduced);
  function paint(time: number, values?: number[]) {
    now = time;
    if (values) bars.receive(values);
    const next = pending;
    pending = undefined;
    drawn.length = 0;
    next?.(now);
    const first = (bead: boolean) => drawn.find((p) => p.col === 0 && p.bead === bead)?.height ?? 0;
    return { drawn: [...drawn], body: first(false), bead: first(true) };
  }
  return { ctx, bars, paint, pending: () => !!pending };
}

it('retains the spectral positions, feathered pigment and a separate bright bead', () => {
  const s = scene();
  for (let band = 0; band < 16; band++) {
    s.bars.clear();
    const bands = Array.from({ length: 16 }, (_, i) => (i === band ? 255 : 0));
    const { drawn } = s.paint(1000 + band, bands);
    const bodies = drawn.filter((p) => !p.bead);
    const highest = bodies.reduce((a, b) => (a.height > b.height ? a : b));
    expect(highest.col).toBe(4 * band);
    expect(highest.height).toBeGreaterThan(100);
    expect(bodies.every((p) => Math.abs(p.floor - 600) < 0.01)).toBe(true);
  }
  expect(s.ctx.putImageData).toHaveBeenCalledTimes(1);
  const atlas = s.ctx.putImageData.mock.lastCall![0] as ImageData;
  const alpha = (x: number, y: number) => atlas.data[4 * (y * atlas.width + x) + 3]!;
  expect(alpha(24, 22)).toBeGreaterThan(alpha(24, 172) * 1.6);
  expect(alpha(24, 172)).toBeLessThan(64);
  expect(alpha(0, 172)).toBeLessThan(3);
  expect(alpha(24, 216)).toBeGreaterThan(180);
  s.bars.refreshPalette();
  s.paint(1200, [255]);
  expect(s.ctx.putImageData).toHaveBeenCalledTimes(2);
});

it('lets the bead accelerate through a sudden drop and catch a new accent', () => {
  const s = scene();
  for (let t = 1000; t <= 1200; t += 20) s.paint(t, [240]);
  const high = s.paint(1220, [240]);
  const a = s.paint(1270, [5]),
    b = s.paint(1320, [5]),
    c = s.paint(1370, [5]);
  expect(high.body - a.body).toBeGreaterThan(75);
  expect(a.bead - a.body).toBeGreaterThan(70);
  expect(c.bead).toBeLessThan(b.bead);
  expect(b.bead - c.bead).toBeGreaterThan((a.bead - b.bead) * 1.35);
  const caught = s.paint(1420, [255]);
  expect(caught.bead - caught.body).toBeLessThan(6);
  expect(caught.bead).toBeGreaterThan(c.bead);
});

it('converges to the same falling trajectory at 15 and 60 Hz, and sleeps after loss of signal', () => {
  const s = scene();
  function drop(fps: number) {
    s.bars.clear();
    for (let i = 0; i <= fps; i++) s.paint(1000 + (i * 1000) / fps, [230]);
    let end;
    for (let i = 1; i <= fps / 3; i++) end = s.paint(2000 + (i * 1000) / fps, [0]);
    return end!.bead;
  }
  expect(Math.abs(drop(15) - drop(60))).toBeLessThan(1);
  s.paint(3000);
  expect(s.pending()).toBe(false);
  expect(s.ctx.clearRect).toHaveBeenLastCalledWith(0, 0, 1220, 600);
  s.paint(4000, [0, 3, NaN]);
  expect(s.pending()).toBe(false);
});

it('tracks a gradual fade without detaching, preserves short pulses, and respects reduced motion', () => {
  const s = scene();
  for (let i = 0; i < 28; i++) {
    const frame = s.paint(1000 + 20 * i, [200 - i]);
    expect(frame.bead - frame.body).toBeLessThan(6);
  }
  s.bars.clear();
  s.bars.receive([200]);
  expect(s.paint(1600, [0]).body).toBeGreaterThan(80);
  s.bars.setReduced(true);
  const reduced = s.paint(1750, Array(16).fill(255));
  expect(reduced.drawn.every((p) => !p.bead && p.height < 100)).toBe(true);
  expect(s.paint(1790).drawn).toHaveLength(0);
});
