// The lamp in the pillar from the side: a stop on the third step, and two drills through the rock between its anchors.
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
/** Down one step: over its end, and stop on the next. */
function* fall(me, edge) {
  me.hold('right');
  yield* me.until((v) => v.me.x > edge - 10, 8);
  me.release(); me.hold('brace');
  yield* me.until((v) => !v.me.onGround, 2);
  yield* me.until((v) => v.me.onGround, 3);
  me.release();
  yield* me.wait(0.3);
}
export const build = (b) => { b.mirror((m) => { m.part(2, -4, 'drill'); m.part(4, -1, 'cannon'); }); };
export function* play(me) {
  yield* me.driveTo(840, { secs: 6 }); yield* shoot(me, LAMPS.b, 30); yield* fall(me, 900); yield* fall(me, 1050);  yield* fall(me, 1200); yield* me.driveTo(1420, { secs: 5, hops: false });
  for (let i = 0; i < 9 && !me.see().gone(LAMPS.c); i++) { yield* me.shootAt({ x: 1910, y: 1690 }, { shots: 1, secs: 7, angle: 2 }); yield* me.wait(0.1); } yield* stair(me);
  yield* me.driveTo(2400, { secs: 6 }); yield* shoot(me, LAMPS.d, 30);
  yield* me.driveTo(980, { secs: 15 }); yield* shoot(me, LAMPS.a, 25);
  for (;;) { if (!me.see().gone(LAMPS.a)) { yield* me.driveTo(980, { secs: 15 }); yield* shoot(me, LAMPS.a, 12); } if (!me.see().gone(LAMPS.c)) { yield* me.driveTo(2100, { near: 8, secs: 15 }); yield* shoot(me, LAMPS.c, 12, { angle: 90 }); } if (!me.see().gone(LAMPS.d)) { yield* me.driveTo(2400, { secs: 6 }); yield* shoot(me, LAMPS.d, 12); } yield* me.wait(0.2); }
}
