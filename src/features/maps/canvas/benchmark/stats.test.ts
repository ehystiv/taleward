import { summarize } from './stats';

describe('summarize', () => {
  it('reports the average fps of steady frames', () => {
    expect(summarize([10, 10, 10, 10])).toEqual({ average: 100, low1: 100 });
  });

  it('reports the slowest 1% of frames as the low', () => {
    const frames = [...Array<number>(99).fill(10), 100];

    const { average, low1 } = summarize(frames);

    expect(low1).toBe(10);
    expect(average).toBeCloseTo(1000 / 10.9);
  });
});
