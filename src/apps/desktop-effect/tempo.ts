/** Estimates travel speed from repeated acoustic attacks. It never generates a beat. */
export function createVisualTempo() {
  const intervals: number[] = [];
  let lastPacket = -Infinity;
  let lastAccent = -Infinity;
  let lastFlux = 0;
  let crest = 0;
  let speed = 1;
  let target = 1;

  function reset() {
    intervals.length = 0;
    lastPacket = lastAccent = -Infinity;
    lastFlux = crest = 0;
    speed = target = 1;
  }

  function observe(flux: number, now: number) {
    if (now < lastPacket || now - lastPacket > 1.5) reset();
    const dt = Number.isFinite(lastPacket) ? now - lastPacket : 0;
    lastPacket = now;
    crest *= Math.exp(-dt / 1.2);
    const strong = flux > Math.max(0.10, crest * 0.56, lastFlux * 1.12 + 0.015);
    const interval = now - lastAccent;
    if (interval > 1.5) {
      intervals.length = 0;
      target = 1;
    }
    // A second lobe or a weak subdivision must not move the previous downbeat.
    if (strong && interval >= 0.27) {
      lastAccent = now;
      if (interval <= 1.25) {
        intervals.push(interval);
        if (intervals.length > 5) intervals.shift();
        const sorted = [...intervals].sort((a, b) => a - b);
        const median = sorted[sorted.length >> 1]!;
        const consistent = intervals.filter((seconds) => Math.abs(seconds - median) < median * 0.17);
        if (consistent.length >= 2 && consistent.length > intervals.length / 2) {
          const period = consistent.reduce((sum, seconds) => sum + seconds, 0) / consistent.length;
          target = Math.max(0.65, Math.min(1.65, 60 / (106 * period)));
        }
      }
    }
    crest = Math.max(crest, flux);
    lastFlux = flux;
    speed += (target - speed) * (1 - Math.exp(-dt / 0.26));
    return speed;
  }

  return { observe, reset };
}
