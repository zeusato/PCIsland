// Cumulative downward changes let each mark remember its own note. A later note
// in the same bin starts at full brightness without reviving the previous trail.
export function createBandRelease() {
  const peaks = new Float64Array(16);
  const losses = new Float64Array(16);
  const visible = new Float64Array(16);
  const silence = new Float64Array(16);
  let updated = -Infinity;
  let received = -Infinity;

  function record(levels: ArrayLike<number>) {
    for (let i = 0; i < 16; i++) {
      const before = peaks[i]!, next = levels[i]!;
      if (before - next > 0.004 + 0.02 * before || (next === 0 && before > 0)) {
        losses[i] = losses[i]! + 1.35 * Math.log((before + 0.0002) / (next + 0.0002));
        peaks[i] = next;
      } else if (next >= before) peaks[i] = next;
    }
  }
  function advance(now: number) {
    const follow = (dt: number) => {
      const k = 1 - Math.exp(-Math.max(0, dt) / 0.060);
      for (let i = 0; i < 16; i++) visible[i] = visible[i]! + k * (losses[i]! - visible[i]!);
    };
    const expires = received + 0.078; // Includes the 66.7 ms interval at 15 Hz.
    if (Number.isFinite(updated) && updated < expires && now > expires) {
      follow(expires - updated);
      updated = expires;
    }
    if (now > expires) record(silence);
    if (Number.isFinite(updated)) follow(now - updated);
    updated = Math.max(updated, now);
  }
  return {
    observe(levels: number[], now: number) {
      advance(now);
      record(levels);
      received = now;
    },
    advance,
    losses,
    gain(band: number, atBirth: number) {
      return Math.exp(-Math.max(0, visible[band]! - atBirth));
    },
    reset() {
      losses.fill(0);
      visible.fill(0);
      peaks.fill(0);
      updated = received = -Infinity;
    },
  };
}
