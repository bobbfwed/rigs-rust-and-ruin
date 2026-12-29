// Off the shore at once and straight up to the can, with no rest at all: the needle is nearly down when it comes.
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 440, 4);
  me.release();
  yield* me.flyTo(1000, 790, { secs: 9, through: true, near: 90 });
  yield* me.flyTo(1560, 700, { secs: 9, through: true, near: 80 });
  yield* me.flyTo(1850, 645, { secs: 6, through: true, near: 32 });
  yield* me.flyTo(3000, 750, { secs: 14, near: 60 });
  yield* me.land();
  yield* me.driveTo(3150, { secs: 8 });
}
