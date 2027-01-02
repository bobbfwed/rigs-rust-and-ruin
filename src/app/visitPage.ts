// What the page itself has to tell the record of a visit: taps and keys, how evenly pictures come in a battle, and which tab counts.

import { padUse } from '../ui/pad/inUse';
import type { AppController } from './controller';

/** Only one tab of a browser counts at a time: the one that is seen. (A lock is let go as soon as it is hidden: a phone does not let a page sleep that holds one.) */
export function myTurn(got: () => void): () => void {
  const locks = navigator.locks as LockManager | undefined;
  if (!locks) { got(); return () => undefined; }
  const stop = new AbortController();
  let letGo = (): void => stop.abort();
  locks.request('rrr-visit', { signal: stop.signal }, () => new Promise<void>((done) => { letGo = done; got(); })).catch(() => undefined);
  return () => letGo();
}

export function startVisit(ctrl: AppController): void {
  const { visit } = ctrl;
  if (!visit) return;
  const quiet = { capture: true, passive: true } as const;
  window.addEventListener('pointerdown', (e) => { if (e.isTrusted) visit.use(e.pointerType === 'touch' ? 'touch' : 'mouse'); }, quiet);
  window.addEventListener('keydown', (e) => { if (e.isTrusted && !e.repeat) visit.use('keys'); }, quiet);
  let loop = 0, last = 0;
  const frame = (now: number): void => {
    if (last > 0) visit.frames.add(now - last);
    last = now;
    loop = requestAnimationFrame(frame);
  };
  ctrl.subscribe(() => {
    // (A controller says nothing by itself; while it is used something changes all the time.)
    if (padUse.on) visit.use('pad');
    const runs = ctrl.state.online?.runner.running === true && !ctrl.paused && !ctrl.waits && document.visibilityState === 'visible';
    if (runs && !loop) { last = 0; loop = requestAnimationFrame(frame); } else if (!runs && loop) { cancelAnimationFrame(loop); loop = 0; }
  });
  document.addEventListener('visibilitychange', () => { last = 0; });
  if (document.visibilityState === 'visible') visit.show();
}
