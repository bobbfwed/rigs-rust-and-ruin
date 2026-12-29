// The jetty with one tank more: enough for a jump on the spot below the cog between the two hops.
export const build = (b) => { b.part(-2, -4, 'tank'); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 2890, 30);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 3420, 4);
  me.release('right');
  yield* me.driveTo(3505, { secs: 4, hops: false, near: 18 });
  yield* me.hop(100);
  yield* me.wait(1.2);
  yield* me.driveTo(3390, { secs: 4, hops: false, near: 20 });
  yield* me.until((v) => v.me.fuel >= 95, 12);
  me.hold('right');
  yield* me.until((v) => v.me.x > 3490, 5);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 4200, 20);
  me.release();
}
