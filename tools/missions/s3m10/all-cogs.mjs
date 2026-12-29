// The three cogs: a stop behind the gallery for a hop straight up, and the last one on the second bank under fire; then the legs, with mortars.
export const build = (b) => { b.unpart(0, -5); b.part(0, -5, 'mortar'); b.mirror((m) => m.part(2, -4, 'mortar')); };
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
  yield* me.driveTo(1868, { secs: 5, near: 12 });
  yield* me.until((v) => v.me.fuel >= 150, 6);
  for (let i = 0; i < 3 && !me.see().gone('cog2'); i++) { yield* me.driveTo(1868, { secs: 3, near: 10 }); yield* me.until((v) => v.me.fuel >= 105, 6); yield* me.hop(100); yield* me.wait(1); }
  yield* over(me, 1945);
  yield* over(me, 2482);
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
/** From one bank to the next: a run, and a hop where a hole holds the wheels. */
function* on(me, x, secs) {
  const end = me.see().t + secs;
  while (me.see().t < end && me.see().me.x < x - 25) {
    yield* me.driveTo(x, { secs: 4 });
    if (me.see().me.x < x - 25) { yield* me.tap('left', 0.5); me.hold('right'); yield* me.wait(0.5); yield* me.hop(100); yield* me.wait(0.8); me.release(); }
  }
}
/** Shells that fall between the brink and the deck: the first leg, and once the Warden stands crooked, the second one through the gap that is left. */
function* legs(me) {
  const crooked = (v) => { const r = v.rig('Warden'); return !r || Math.abs(r.lean) > 12 || r.y > 815; };
  for (let n = 0; n < 40 && me.see().left > 1 && me.see().rig('Warden'); n++) {
    if (me.see().me.guns === 0) return;
    yield* me.shootAt(crooked(me.see()) ? { x: 5216, y: 1040 } : { x: 4970, y: 930 }, { shots: 1, secs: 8 });
    yield* me.wait(0.1);
  }
}
export function* play(me) {
  yield* journey(me);
  yield* on(me, 3300, 12);
  yield* legs(me);
}
