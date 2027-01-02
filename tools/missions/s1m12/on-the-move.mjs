// For the clock: two scatterguns more, and never a stop. Each lamp is shot at while the rig rolls under it.
export const build = (b) => { b.mirror((m) => m.part(2, -4, 'scatter')); };
/** Keeps the arrow on a lamp from `from` on, and fires as often as it can, until it is out or the rig is past `to`. */
function* pass(me, lamp, from, to) {
  yield* me.until((v) => v.me.x > from, 25);
  while (!me.see().gone(lamp) && me.see().me.x < to) {
    const v = me.see(), t = v.thing(lamp), x = v.me.x + v.me.vx * 0.3, y = v.me.y - 45;
    me.aim((Math.atan2(y - t.y, t.x - x) * 180) / Math.PI + Math.abs(t.x - x) / 90, 100);
    yield* me.wait(0.35);
    if (me.see().me.ready >= 1) yield* me.tap('fire', 0.1);
  }
  return me.see().gone(lamp);
}
export function* play(me) {
  me.hold('right');
  yield* pass(me, 'lamp1', 480, 1200);
  yield* pass(me, 'lamp2', 1560, 1880);
  if (!(yield* pass(me, 'lamp3', 1850, 2400))) { me.release(); yield* me.shootAt('lamp3', { shots: 6, secs: 20 }); me.hold('right'); }
  yield* pass(me, 'lamp4', 2480, 2850);
  me.release();
  yield* me.shootAt('lamp4', { shots: 8, secs: 20 });
}
