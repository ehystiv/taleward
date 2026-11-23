import type { FogMode, FogPoint } from '../../../bindings';

/** What a stroke session needs from the core. */
export type FogStrokeSink = {
  begin(mode: FogMode): Promise<string>;
  add(strokeId: string, points: FogPoint[], radius: number): Promise<unknown>;
  end(strokeId: string): Promise<unknown>;
};

/**
 * One brush drag as seen by the core. Points are buffered and sent by `flush` (the scene calls it
 * once per frame); calls run in order after `begin` resolves.
 */
export class FogStrokeSession {
  private buffer: FogPoint[] = [];
  private tail: Promise<string>;

  constructor(
    private readonly sink: FogStrokeSink,
    mode: FogMode,
    private readonly radius: number,
  ) {
    this.tail = sink.begin(mode);
    this.tail.catch(() => {});
  }

  add(point: FogPoint) {
    this.buffer.push(point);
  }

  flush() {
    if (!this.buffer.length) return;
    const points = this.buffer;
    this.buffer = [];
    this.then((id) => this.sink.add(id, points, this.radius));
  }

  end() {
    this.flush();
    this.then((id) => this.sink.end(id));
  }

  // A failed batch must not stop the stroke from being ended.
  private then(step: (id: string) => Promise<unknown>) {
    this.tail = this.tail.then(async (id) => {
      await step(id).catch(() => {});
      return id;
    });
    this.tail.catch(() => {});
  }
}
