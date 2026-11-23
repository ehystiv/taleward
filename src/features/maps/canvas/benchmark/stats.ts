export type FpsSummary = { average: number; low1: number };

/** Average fps and the fps of the slowest 1% of frames, from frame durations in ms. */
export function summarize(frameMs: number[]): FpsSummary {
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const slowest = [...frameMs]
    .sort((a, b) => b - a)
    .slice(0, Math.max(1, Math.ceil(frameMs.length / 100)));
  return { average: 1000 / mean(frameMs), low1: 1000 / mean(slowest) };
}
