// Two more guns, and let it come: shell after shell, and nearer only when it hides.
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
  yield* me.driveTo(640, { secs: 4 });
  yield* fight(me);
}
