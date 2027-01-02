// Five mortars on the edge of the hill: the bell, then every floor from the top down, each at the ends that hold it. The last one from the door.
const low = (y) => (v) => { const r = v.rig('Landlord'); return !r || r.y > y; };
function* at(me, x, y, done, n = 8, how = {}) { for (let i = 0; i < n && !done(me.see()); i++) { yield* me.shootAt({ x, y }, { shots: 1, secs: 7, ...how }); yield* me.wait(0.6); } }
/** It has rolled out of the tower: then it is shot at itself. */
const out = (me) => { const r = me.see().rig('Landlord'); return r && r.y > 1400 && (r.x < 1350 || r.x > 1970); };
/** The two ends of a floor by turns, until what stands on it is below it. */
function* both(me, y, n = 12) { const d = low(y + 20); for (let i = 0; i < n && !d(me.see()); i++) { yield* at(me, 1430, y, d, 1); yield* at(me, 1890, y, d, 1); } }
/** From the hill, all the floors that can be seen from there. */
function* down(me) { yield* both(me, 446); yield* at(me, 1430, 846, low(870), 9); yield* at(me, 1890, 1246, low(1270), 9); }
/** Down the hill, and the last floor from the door. */
function* door(me) {
  me.hold('right'); yield* me.until((v) => v.me.y > 1560, 8); me.release(); yield* me.until((v) => v.me.onGround && !v.me.lying, 3);
  yield* me.driveTo(1140, { secs: 5 });
  for (;;) { yield* (out(me) ? me.shootAt('Landlord', { shots: 1, secs: 6 }) : both(me, 1650, 1)); yield* me.wait(0.1); }
}
export const build = (b) => { b.unpart(0, -5); b.part(0, -5, 'mortar'); b.mirror((m) => m.part(2, -4, 'mortar')); b.mirror((m) => m.part(4, -1, 'mortar')); };
export function* play(me) {
  yield* me.driveTo(850, { secs: 8 }); for (let i = 0; i < 5 && !me.see().gone('lamp1'); i++) { yield* me.shootAt('lamp1', { shots: 1, secs: 7 }); yield* me.wait(0.6); } yield* down(me); yield* door(me);
}
