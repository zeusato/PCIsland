import { describe, expect, it } from 'vitest';
import { analyzeLight } from './spectrum';

function tone(index: number) {
  return Array.from({ length: 16 }, (_, i) => (i === index ? 255 : 0));
}

describe('wallpaper light response', () => {
  it('preserves silence, separates the bass, tonal and air emitters', () => {
    const silence = analyzeLight([], [], 1);
    expect([silence.bass, ...silence.tones, silence.air, silence.attack]).toEqual(Array(9).fill(0));
    expect(analyzeLight(tone(1), [], 1).bass).toBe(1);
    const mid = analyzeLight(tone(7), [], 1);
    expect(mid.tones[3]).toBeGreaterThan(0.6);
    expect([mid.bass, mid.air, mid.tones[0]]).toEqual([0, 0, 0]);
    expect(analyzeLight(tone(14), [], 1).air).toBe(1);
  });
  it('sends a struck note upward once and anchors its origin by frequency', () => {
    const low = analyzeLight(tone(3), [], 1);
    const high = analyzeLight(tone(9), [], 1);
    expect(low.attack).toBeGreaterThan(0.8);
    expect(high.origin).toBeGreaterThan(low.origin);
    expect(analyzeLight(tone(9), tone(9), 2).attack).toBe(0);
  });
  it('keeps a sustained note in every native frequency band visible after its transient', () => {
    for (let i = 0; i < 16; i++) {
      const frame = analyzeLight(tone(i), tone(i), 2);
      expect(frame.attack).toBe(0);
      expect(Math.max(frame.bass, frame.air, ...frame.tones)).toBeGreaterThan(0.24);
    }
  });
  it('locates quiet attacks against held music at both ends of the spectrum', () => {
    const held = Array<number>(16).fill(30);
    held[7] = 160;
    const quietKick = [...held];
    const quietHat = [...held];
    quietKick[0] = quietHat[15] = 66;
    const low = analyzeLight(quietKick, held, 1);
    const high = analyzeLight(quietHat, held, 1);
    expect(low.bassAttack).toBeGreaterThan(0.13);
    expect(high.airAttack).toBeGreaterThan(0.13);
    expect([low.airAttack, high.bassAttack]).toEqual([0, 0]);
    expect(high.origin - low.origin).toBeGreaterThan(0.8);
    expect(analyzeLight(held.map((v) => v + 1), held, 1).attack).toBe(0);
  });
});
