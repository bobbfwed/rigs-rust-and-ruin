// The high lamp from the rim, then down the whole stair: the cave from the floor of the canyon, the chimney from right below it, and the moving one last. Big wheels and two more cannons.
const LAMPS = { a: 'lamp1', b: 'lamp2', c: 'lamp3', d: 'lamp4' };
function* shoot(me, lamp, secs, how = {}) { const end = me.see().t + secs; while (!me.see().gone(lamp) && me.see().t < end) { yield* me.shootAt(lamp, { shots: 1, secs: 6, ...how }); yield* me.wait(0.1); } }
/** Down the stair without a stop: a fall of three hundred does a rig no harm. */
function* stair(me) {
  const end = me.see().t + 22;
  me.hold('right');
  while (me.see().me.y < 2400 && me.see().t < end) { const v = me.see(); if (v.me.stuck) { yield* me.hop(60); yield* me.wait(0.5); } yield* me.wait(0.05); }
  me.release();
  yield* me.until((v) => v.me.onGround && !v.me.lying, 3);
}
/** From right below the chimney, straight up; and back below it whenever a hit or a blast has moved the rig. */
function* chimney(me, secs) {
  const end = me.see().t + secs;
  while (!me.see().gone(LAMPS.c) && me.see().t < end) {
    for (let i = 0; i < 3 && Math.abs(me.see().me.x - 2100) > 26; i++) yield* me.driveTo(2100, { near: 18, secs: 4, hops: false });
    yield* me.shootAt(LAMPS.c, { shots: 1, secs: 6, angle: 90 });
    yield* me.wait(0.1);
  }
}
export const build = (b) => { b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); }); b.mirror((m) => m.part(2, -4, 'cannon')); };
export function* play(me) {
  yield* me.driveTo(840, { secs: 6 }); yield* shoot(me, LAMPS.b, 30); yield* stair(me);
  yield* me.driveTo(980, { secs: 15 }); yield* shoot(me, LAMPS.a, 40);
  yield* me.driveTo(2100, { near: 18, secs: 15 }); yield* chimney(me, 40);
  yield* me.driveTo(2400, { secs: 6 }); yield* shoot(me, LAMPS.d, 30);
  for (;;) { if (!me.see().gone(LAMPS.a)) { yield* me.driveTo(980, { secs: 15 }); yield* shoot(me, LAMPS.a, 12); } if (!me.see().gone(LAMPS.c)) { yield* me.driveTo(2100, { near: 18, secs: 15 }); yield* chimney(me, 20); } if (!me.see().gone(LAMPS.d)) { yield* me.driveTo(2400, { secs: 6 }); yield* shoot(me, LAMPS.d, 12); } yield* me.wait(0.2); }
}
