// The same way through the tower, but the Tenant goes first.
const low = (y) => (v) => { const r = v.rig('Landlord'); return !r || r.y > y; };
function* at(me, x, y, done, n = 8, how = {}) { for (let i = 0; i < n && !done(me.see()); i++) { yield* me.shootAt({ x, y }, { shots: 1, secs: 7, ...how }); yield* me.wait(0.6); } }
/** It has rolled out of the tower: then it is shot at itself. */
const out = (me) => { const r = me.see().rig('Landlord'); return r && r.y > 1400 && (r.x < 1350 || r.x > 1970); };
/** The two ends of a floor by turns, until what stands on it is below it. */
function* both(me, y, n = 12) { const d = low(y + 20); for (let i = 0; i < n && !d(me.see()); i++) { yield* at(me, 1430, y, d, 1); yield* at(me, 1890, y, d, 1); } }
/** From the hill, all the floors that can be seen from there. */
function* down(me) { yield* both(me, 446); yield* at(me, 1430, 846, low(870), 9); yield* at(me, 1890, 1246, low(1270), 9); }
/** From below, straight up through the hole in the floor between: the end of a floor at x. */
function* under(me, x, y, done, n) { for (let i = 0; i < n && !done(me.see()); i++) { if (Math.abs(me.see().me.x - x) > 30) yield* me.driveTo(x, { secs: 4, near: 20, hops: false }); yield* me.shootAt({ x, y: y + 16 }, { shots: 1, secs: 7, angle: 90 }); yield* me.wait(0.6); } }
const never = () => false;
/** Over to the balcony and in at the window; one end of the top floor from right below it; then down through the hole past the other cog and its keeper, and the other end from there. */
function* inside(me) {
  yield* me.flyTo(960, 690, { secs: 5, near: 50, through: true }); yield* me.flyTo(1215, 720, { secs: 6, near: 35 }); yield* me.land({ x: 1225 });
  yield* me.driveTo(1430, { secs: 6, near: 15 });
  yield* under(me, 1430, 446, never, 2);
  yield* me.driveTo(1900, { secs: 6, near: 15 }); yield* me.until((v) => v.me.onGround && v.me.y > 1150, 4);
  for (let i = 0; i < 5 && me.see().rig('Tenant') && me.see().me.y < 1300; i++) { yield* me.shootAt('Tenant', { shots: 1, secs: 6 }); yield* me.wait(0.1); }
  for (let i = 0; i < 3 && !me.see().gone('cog1') && me.see().me.y < 1300; i++) { yield* me.until((v) => v.me.fuel >= 50, 4); yield* me.flyTo(1740, 1075, { secs: 4, near: 18 }); yield* me.land({ x: 1890 }); }
  // (As soon as it comes down: out of the window on the other side.)
  for (let i = 0; i < 5 && me.see().me.y < 1300 && !low(440)(me.see()); i++) { yield* under(me, 1890, 446, low(440), 1); yield* me.until(low(440), 1.6); }
  yield* go(me, 2100, 5); yield* me.until((v) => v.me.onGround, 3);
  yield* me.driveTo(2170, { secs: 5 });
  yield* both(me, 446, 1); yield* at(me, 1430, 846, low(870), 3); yield* at(me, 1890, 1246, low(1270), 9);
  for (;;) { yield* (out(me) ? me.shootAt('Landlord', { shots: 1, secs: 6 }) : both(me, 1650, 1)); yield* me.wait(0.1); }
}
/** On without a stop: over what lies in the way. */
function* go(me, x, secs) { const side = x > me.see().me.x ? 1 : -1, end = me.see().t + secs; me.hold(side > 0 ? 'right' : 'left'); while ((x - me.see().me.x) * side > 0 && me.see().t < end) { if (me.see().me.stuck) { yield* me.hop(60); yield* me.wait(0.4); } yield* me.wait(0.05); } me.release(); }
export const build = (b) => { b.mirror((m) => { m.part(2, 0, 'thruster'); m.part(2, -4, 'cannon'); }); };
export function* play(me) {
  yield* me.driveTo(820, { secs: 8 }); yield* inside(me);
}
