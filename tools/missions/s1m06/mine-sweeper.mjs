// A gun in front: every mine on the lower road is shot from afar before the cart comes near.
export const build = (b) => { b.beam(2, 0, 5, 0); b.beam(2, -2, 5, 0); b.part(5, 0, 'cannon', 45); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 390, 15);
  me.release();
  yield* me.until((v) => v.me.y > 800 && v.me.onGround, 6);
  for (const [mine, x] of [['mine1', 580], ['mine2', 1220], ['mine3', 2120]]) {
    yield* me.driveTo(x);
    yield* me.shootAt(mine, { shots: 7, secs: 25 });
  }
  yield* me.driveTo(2930);
}
