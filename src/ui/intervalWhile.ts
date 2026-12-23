// A repeating timer that runs only while it has something to do: started when `wanted()` becomes
// true (looked at on every change the page announces, and after every tick), stopped as soon as it
// is false. A page that keeps an interval for its whole life wakes the phone every time it fires,
// even on screens where it only returns early.

export interface IntervalTimers {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

const realTimers: IntervalTimers = {
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>),
};

export interface IntervalWhileOptions {
  /** Called with a function to run on every change; returns the way to stop listening. */
  subscribe(fn: () => void): () => void;
  /** Whether the timer has something to do now. */
  wanted(): boolean;
  tick(): void;
  ms: number;
  /** Tick once at once when the timer starts (so nothing waits a whole period). */
  tickOnStart?: boolean;
  /** Called when the timer stops (to forget what the ticks kept). */
  stopped?(): void;
  timers?: IntervalTimers;
}

export interface IntervalWhile {
  readonly running: boolean;
  /** Look at `wanted()` again now. */
  check(): void;
  /** Stop for good. */
  dispose(): void;
}

export function intervalWhile(o: IntervalWhileOptions): IntervalWhile {
  const timers = o.timers ?? realTimers;
  let handle: unknown = null;
  let disposed = false;
  const wanted = (): boolean => { try { return o.wanted(); } catch { return false; } };
  const stop = (): void => {
    if (handle === null) return;
    timers.clearInterval(handle);
    handle = null;
    o.stopped?.();
  };
  const tick = (): void => {
    if (!wanted()) { stop(); return; }
    o.tick();
  };
  const check = (): void => {
    if (disposed) return;
    const on = wanted();
    if (on && handle === null) {
      handle = timers.setInterval(tick, o.ms);
      if (o.tickOnStart) o.tick();
    } else if (!on) stop();
  };
  const off = o.subscribe(check);
  check();
  return {
    get running(): boolean { return handle !== null; },
    check,
    dispose(): void { disposed = true; off(); stop(); },
  };
}
