// The hollow under the hilltop: a volley on the crust when it is up there, and it sits in a pit. Then nearer, and down onto it.
export const build = (b) => { b.part(-2, -4, 'cannon'); b.part(2, -4, 'cannon'); };
/** Volley after volley. Whoever gets no shot away, or hits nothing for long, goes nearer. */
function* fight(me) {
  let dull = 0;
  while (me.see().rig('Second')) {
    const n = me.see().shots.length;
    yield* me.shootAt('Second', { shots: 2, secs: 11 });
    yield* me.wait(0.1);
    const v = me.see(), f = v.rig('Second');
    if (!f) return;
    dull = v.shots.length > n && v.shots.slice(n).some((s) => s.hit === 'Second') ? 0 : dull + 1;
    if (v.me.lying) { me.level(); yield* me.wait(1.5); }
    if (v.shots.length === n || dull >= 2) { dull = 0; yield* me.driveTo(v.me.x + Math.sign(f.x - v.me.x) * 230, { secs: 4 }); }
  }
}
export function* play(me) {
  yield* me.driveTo(700, { secs: 4 });
  yield* me.aimAt({ x: 1660, y: 565 });
  yield* me.until((v) => { const f = v.rig('Second'); return !f || (f.x < 2150 && f.y < 680); }, 25);
  yield* me.shootAt({ x: 1640, y: 565 }, { shots: 2, secs: 9 });
  yield* fight(me);
}
