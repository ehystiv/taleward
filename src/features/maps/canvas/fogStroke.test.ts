import { FogStrokeSession, type FogStrokeSink } from './fogStroke';

const sink = () => {
  const calls: unknown[][] = [];
  const fake: FogStrokeSink = {
    begin: (mode) => Promise.resolve(`s-${mode}`),
    add: (id, points, radius) => Promise.resolve(calls.push(['add', id, points.length, radius])),
    end: (id) => Promise.resolve(calls.push(['end', id])),
  };
  return { calls, fake };
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const point = (x: number) => ({ x, y: 0 });

describe('FogStrokeSession', () => {
  it('sends the buffered points as one batch per flush', async () => {
    const { calls, fake } = sink();
    const session = new FogStrokeSession(fake, 'cover', 50);

    [1, 2, 3].forEach((x) => session.add(point(x)));
    session.flush();
    session.add(point(4));
    session.flush();
    await settle();

    expect(calls).toEqual([
      ['add', 's-cover', 3, 50],
      ['add', 's-cover', 1, 50],
    ]);
  });

  it('sends nothing when no point is buffered', async () => {
    const { calls, fake } = sink();
    const session = new FogStrokeSession(fake, 'reveal', 20);

    session.flush();
    await settle();

    expect(calls).toEqual([]);
  });

  it('flushes the rest and then ends the stroke', async () => {
    const { calls, fake } = sink();
    const session = new FogStrokeSession(fake, 'reveal', 20);

    session.add(point(1));
    session.end();
    await settle();

    expect(calls).toEqual([
      ['add', 's-reveal', 1, 20],
      ['end', 's-reveal'],
    ]);
  });

  it('still ends the stroke when a batch fails', async () => {
    const { calls, fake } = sink();
    const session = new FogStrokeSession(
      { ...fake, add: () => Promise.reject(new Error('boom')) },
      'cover',
      20,
    );

    session.add(point(1));
    session.end();
    await settle();

    expect(calls).toEqual([['end', 's-cover']]);
  });

  it('sends nothing further when the stroke could not begin', async () => {
    const { calls, fake } = sink();
    const session = new FogStrokeSession(
      { ...fake, begin: () => Promise.reject(new Error('no')) },
      'cover',
      20,
    );

    session.add(point(1));
    session.end();
    await settle();

    expect(calls).toEqual([]);
  });
});
