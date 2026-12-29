// Three steps of engine cannot be paid, but two are enough to stop twice for a lamp.
export const build = (b) => { b.tune('engine'); b.tune('engine'); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1560, 25);
  me.release();
  yield* me.shootAt('lamp1', { shots: 2, secs: 8 });
  me.hold('right');
  yield* me.until((v) => v.me.x > 1830, 25);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 2510, 10);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 3820, 30);
  me.release();
  yield* me.shootAt('lamp2', { shots: 2, secs: 8 });
  yield* me.driveTo(4210);
}
