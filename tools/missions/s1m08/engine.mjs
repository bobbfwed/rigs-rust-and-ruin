// Two steps of engine, and the same way.
export const build = (b) => { b.tune('engine'); b.tune('engine'); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1830, 25);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 2510, 10);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 4210, 30);
  me.release();
}
