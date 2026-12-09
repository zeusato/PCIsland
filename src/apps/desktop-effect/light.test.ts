import { afterEach, expect, it, vi } from 'vitest';
import { createRisingLight } from './light';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('a single note starts at the taskbar, travels upward, then lets the render loop sleep', () => {
  let paint: FrameRequestCallback | undefined;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    paint = cb;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
  const canvas = document.createElement('canvas');
  Object.defineProperties(canvas, { clientWidth: { value: 192 }, clientHeight: { value: 108 } });
  const grad = { addColorStop: vi.fn() };
  const context = {
    createImageData: (w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(4 * w * h),
    }),
    putImageData: vi.fn(),
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    scale: vi.fn(),
    translate: vi.fn(),
    createRadialGradient: () => grad,
    fillRect: vi.fn(),
  };
  canvas.getContext = vi.fn(() => context) as unknown as typeof canvas.getContext;
  const light = createRisingLight(canvas);
  const run = (time: number) => {
    const cb = paint;
    expect(cb).toBeDefined();
    paint = undefined;
    cb!(time);
  };
  function illuminatedRows() {
    const image = context.putImageData.mock.lastCall![0];
    const rows = new Set<number>();
    for (let pixel = 0; pixel < image.width * image.height; pixel++) {
      if (image.data[4 * pixel + 3] > 8) rows.add(Math.floor(pixel / image.width));
    }
    return [...rows];
  }
  const note = Array.from({ length: 16 }, (_, i) => (i === 6 ? 255 : 0));
  light.receive(note);
  run(1000);
  const foot = illuminatedRows();
  expect(Math.max(...foot)).toBe(107);
  expect(Math.min(...foot)).toBeGreaterThan(100);
  for (let time = 1034; time <= 1340; time += 34) {
    clock.mockReturnValue(time);
    light.receive(note);
    run(time);
  }
  const traveling = illuminatedRows();
  expect(Math.min(...traveling)).toBeLessThan(97);
  run(1530);
  expect(illuminatedRows()).toHaveLength(0);
  run(3400);
  expect(context.clearRect).toHaveBeenCalled();
  expect(paint).toBeUndefined();
});
