import { expect, it } from 'vitest';
import { createVisualTempo } from './tempo';

function play(bpm: number, fps: number) {
  const tempo = createVisualTempo();
  let speed = 1;
  let previous = -1;
  for (let frame = 0; frame < fps * 8; frame++) {
    const subdivision = Math.floor(frame * bpm * 4 / (60 * fps));
    const attack = subdivision === previous ? 0 : subdivision % 4 === 0 ? 0.8 : 0.16;
    speed = tempo.observe(attack, frame / fps);
    previous = subdivision;
  }
  return speed;
}

it.each([15, 30, 60])('follows real 72 and 144 BPM accents despite weaker subdivisions at %i FPS', fps => {
  expect(play(72, fps)).toBeCloseTo(72 / 106, 1);
  expect(play(144, fps)).toBeCloseTo(144 / 106, 1);
});

it('keeps an isolated attack or drone neutral and forgets the previous track on a gap', () => {
  const tempo = createVisualTempo();
  for (let i = 0; i < 80; i++) expect(tempo.observe(i === 0 ? 1 : 0, i / 30)).toBe(1);
  for (let i = 80; i < 240; i++) tempo.observe(i % 10 === 0 ? 0.8 : 0, i / 30);
  expect(tempo.observe(0, 8)).toBeGreaterThan(1.4);
  expect(tempo.observe(0.8, 12)).toBe(1);
});
