// Up onto the first bank for the last cog, in full view of the Warden, and only then the volleys at the legs.
export const build = (b) => { b.mirror((m) => m.part(2, -4, 'cannon')); b.part(0, -2, 'tank'); b.beam(-4, 3, -7, 3, 'steel'); b.beam(-4, -1, -7, 3, 'steel'); b.part(-7, 3, 'bigwheel'); };
/** The leap, the gallery and its mines, and the stone in the lake. */
function* journey(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 370, 10);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 1060, 8);
  yield* me.driveTo(1120, { secs: 4 });
  yield* me.shootAt('mine1', { shots: 4, secs: 14, angle: 6 });
  yield* me.driveTo(1430, { secs: 6 });
  yield* me.shootAt('mine2', { shots: 4, secs: 14, angle: 6 });
  yield* me.driveTo(1700, { secs: 6 });
  yield* over(me, 1945);
  yield* over(me, 2450);
}
/** A run and a full hop from the brink at x. */
function* over(me, x) {
  yield* me.driveTo(x - 235, { secs: 5, near: 20 });
  yield* me.until((v) => v.me.fuel >= 105, 9);
  me.hold('right');
  yield* me.until((v) => v.me.x > x - 208, 3);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > x + 130, 2);
  me.release();
  yield* me.until((v) => v.me.onGround, 2);
}
export function* play(me) {
  yield* journey(me);
  yield* me.shootAt('Porter', { shots: 3, secs: 12 });
  for (let i = 0; i < 4 && !me.see().gone('cog3'); i++) {
    yield* me.driveTo(3135, { secs: 7 });
    yield* me.until((v) => v.me.fuel >= 100 || v.gone('cog3'), 6);
    if (Math.abs(me.see().me.x - 3150) < 60 && !me.see().gone('cog3')) yield* me.hop(100);
    yield* me.wait(0.8);
  }
  yield* me.shootAt({ x: 4150, y: 940 }, { shots: 10, secs: 50 });
  yield* me.shootAt('Warden', { shots: 20, secs: 60 });
}
