// The rig as it is, without a mistake: down through the ditch, one hop over the hole, one onto the gangway.
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1880, 25);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 2560, 10);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 4230, 30);
  me.release();
}
