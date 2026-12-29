// The jetty with one tank more: enough for a jump on the spot below the cog between the two hops.
export const build = (b) => { b.part(-2, -4, 'tank'); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 3190, 34);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 3710, 4);
  me.release('right');
  for (let i = 0; i < 2 && !me.see().gone('cog1'); i++) {
    yield* me.driveTo(3830, { secs: 4, hops: false, near: 22 });
    yield* me.hop(100);
    yield* me.wait(1.2);
  }
  yield* me.driveTo(3705, { secs: 4, hops: false, near: 25 });
  yield* me.until((v) => v.me.fuel >= 100, 9);
  me.hold('right');
  yield* me.until((v) => v.me.x > 3830, 5);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 4550, 20);
  me.release();
}
