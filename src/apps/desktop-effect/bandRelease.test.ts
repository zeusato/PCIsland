import { expect, it } from 'vitest';
import { createBandRelease } from './bandRelease';

const note = (band: number, level = 0.8) => Array.from({ length: 16 }, (_, i) => i === band ? level : 0);

it.each([[1, 14], [5, 6]])('releases the emitting band %i independently of band %i', (from, to) => {
  const gate = createBandRelease();
  gate.observe(note(from), 1);
  const old = gate.losses[from]!;
  gate.observe(note(to), 1.04);
  const fresh = gate.losses[to]!;
  gate.observe(note(to), 1.10);
  gate.advance(1.16);
  expect(gate.gain(from, old)).toBeLessThan(0.01);
  expect(gate.gain(to, fresh)).toBe(1);
  gate.observe(note(from), 1.17);
  const replay = gate.losses[from]!;
  expect(gate.gain(from, old)).toBeLessThan(0.01);
  expect(gate.gain(from, replay)).toBe(1);
  gate.advance(1.36);
  expect(gate.gain(from, replay)).toBeLessThan(0.01);
});

it('dims a quieter held band and fades a missing stream on wall-clock time', () => {
  const gate = createBandRelease();
  gate.observe(note(3), 1);
  const birth = gate.losses[3]!;
  gate.observe(note(3, 0.2), 1.03);
  gate.observe(note(3, 0.2), 1.09);
  gate.advance(1.13);
  expect(gate.gain(3, birth)).toBeLessThan(0.26);
  gate.advance(1.29);
  expect(gate.gain(3, birth)).toBeLessThan(0.01);
});
