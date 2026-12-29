// Back into the basin for the cog before the water is in there, and then the jetty.
export const build = (b) => { b.tune('engine'); b.part(-2, -4, 'tank'); };
export function* play(me) {
  yield* me.driveTo(200, { secs: 7, near: 30, hops: false });
  me.hold('right');
  yield* me.until((v) => v.me.x > 3190, 34);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 3710, 4);
  me.release('right');
  yield* me.driveTo(3705, { secs: 4, hops: false, near: 25 });
  yield* me.until((v) => v.me.fuel >= 100, 9);
  me.hold('right');
  yield* me.until((v) => v.me.x > 3820, 5);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 4550, 20);
  me.release();
}
