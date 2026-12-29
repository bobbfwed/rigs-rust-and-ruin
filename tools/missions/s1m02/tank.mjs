// A tank on the back: no waiting any more.
export const build = (b) => b.part(0, -2, 'tank');
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 915, 20);
  yield* me.hop();
  yield* me.until((v) => v.me.x > 1470, 8);
  yield* me.hop();
  yield* me.until((v) => v.me.onGround && v.me.x > 1890, 4);
  yield* me.driveTo(2450, { secs: 25 });
}
