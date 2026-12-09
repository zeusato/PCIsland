import { afterEach, expect, it, vi } from 'vitest';
import { createTaskbarAccents } from './taskbarParticles';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function scene(mode: 'ripples' | 'stardust', reduced = false) {
  let pending: FrameRequestCallback | undefined;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { pending = cb; return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => { pending = undefined; });
  const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
  const gradient = () => ({ addColorStop: vi.fn() });
  const ctx = {
    clearRect: vi.fn(), drawImage: vi.fn(), fillRect: vi.fn(), putImageData: vi.fn(),
    createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    createRadialGradient: gradient, createLinearGradient: gradient,
    beginPath: vi.fn(), moveTo: vi.fn(), quadraticCurveTo: vi.fn(), fill: vi.fn(),
    save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(), rotate: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => ctx as unknown as CanvasRenderingContext2D,
  );
  const canvas = document.createElement('canvas');
  Object.defineProperties(canvas, { clientWidth: { value: 960 }, clientHeight: { value: 600 } });
  const effect = createTaskbarAccents(canvas, mode);
  effect.setReduced(reduced);
  const render = (ms: number) => {
    clock.mockReturnValue(ms);
    const cb = pending;
    expect(cb).toBeDefined();
    pending = undefined;
    ctx.drawImage.mockClear();
    cb!(ms);
    return ctx.drawImage.mock.calls;
  };
  function note(band: number) {
    effect.receive(Array.from({ length: 16 }, (_, i) => i === band ? 240 : 0));
  }
  return { note, render, effect, ctx, clock, active: () => Boolean(pending) };
}

it.each(['ripples', 'stardust'] as const)('%s rises from the taskbar and releases the canvas after one note', (mode) => {
  const { note, render, effect, active, ctx, clock } = scene(mode);
  effect.receive(Array(16).fill(0));
  expect(active()).toBe(false);
  note(8);
  const first = render(1000);
  expect(first.length).toBeGreaterThan(0);
  const [, x, y, width, height] = first[0]!;
  expect(Math.abs(600 - (y + height / 2))).toBeLessThan(5);
  for (let time = 1050; time <= 1600; time += 50) {
    clock.mockReturnValue(time);
    note(8);
    if (time < 1600) render(time);
  }
  const later = render(1600)[0]!;
  expect(later[2] + later[4] / 2).toBeLessThan(y + height / 2 - 20);
  expect(Math.abs(later[1] + later[3] / 2 - (x + width / 2))).toBeLessThan(8);
  expect(render(4500)).toHaveLength(0);
  expect(ctx.clearRect).toHaveBeenLastCalledWith(0, 0, 960, 600);
  expect(active()).toBe(false);
});

it('keeps releasing wavefronts for sustained notes after the attack', () => {
  const { note, render } = scene('ripples');
  note(8);
  for (let ms = 1000; ms <= 1750; ms += 50) {
    render(ms);
    note(8);
  }
  const crests = render(1800);
  expect(crests.length).toBeGreaterThan(1);
  expect(crests[0]![2]).toBeLessThan(crests[1]![2]);
});

it('reduces the rise of stardust and omits trails when reduced motion is enabled', () => {
  const { note, render, ctx, effect, active, clock } = scene('stardust', true);
  note(14);
  render(1000);
  for (let time = 1050; time <= 1600; time += 50) {
    clock.mockReturnValue(time);
    note(14);
    if (time < 1600) render(time);
  }
  const [, , y, , height] = render(1600)[0]!;
  expect(600 - (y + height / 2)).toBeLessThan(22);
  expect(ctx.fill).not.toHaveBeenCalled();
  effect.clear();
  expect(active()).toBe(false);
});

it.each(['ripples', 'stardust'] as const)('%s can accent a beat immediately after a sustained emission', (mode) => {
  const { render, effect, clock } = scene(mode);
  const held = Array<number>(16).fill(85);
  const strike = [...held];
  strike[15] = 225;
  function births(bands: number[], ms: number) {
    clock.mockReturnValue(ms);
    effect.receive(bands);
    return render(ms).filter(([, , y, , height]) =>
      mode === 'ripples' ? y >= 599 : y + height / 2 > 599.99,
    ).length;
  }
  births(held, 1000);
  let naturalBirth = 0;
  for (let frame = 1; frame < 100 && !naturalBirth; frame++) {
    const time = 1000 + frame * 34;
    if (births(held, time) && time > 1150) naturalBirth = time;
  }
  expect(naturalBirth).toBeGreaterThan(0);
  expect(births(strike, naturalBirth + 34)).toBeGreaterThanOrEqual(mode === 'ripples' ? 1 : 6);
});

it.each(['ripples', 'stardust'] as const)('%s extinguishes left-hand trails while a different midrange note sounds', (mode) => {
  const { clock, note, render } = scene(mode);
  let centers: number[] = [];
  for (let ms = 1000; ms <= 1816; ms += 34) {
    clock.mockReturnValue(ms);
    note(ms < 1680 ? 4 : 10);
    centers = render(ms).map(([, x, , w]) => x + w / 2);
    if (ms === 1646) expect(centers.some(x => x < 430)).toBe(true);
  }
  expect(centers.length).toBeGreaterThan(0);
  expect(centers.every(x => x > 450)).toBe(true);
});
