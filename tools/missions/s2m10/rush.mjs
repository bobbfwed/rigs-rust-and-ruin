// Scatterguns and a better engine: up the hill at once, and at it from close by, where every pellet meets it.
export const build = (b) => { b.unpart(0, -5); b.part(0, -5, 'scatter', 0); b.part(-2, -4, 'scatter', 0); b.part(2, -4, 'scatter', 0); b.tune('engine'); };
export function* play(me) {
  for (;;) {
    yield* me.wait(0.05);
    const v = me.see(), f = v.rig('Second');
    if (!f) return;
    const far = f.x - v.me.x;
    if (Math.abs(far) > 260) { me.release('left', 'right'); me.hold(far > 0 ? 'right' : 'left'); yield* me.wait(0.15); if (Math.abs(far) < 520) yield* me.shootAt('Second', { shots: 1, secs: 3 }); continue; }
    me.release('left', 'right');
    yield* me.shootAt('Second', { shots: 1, secs: 4 });
  }
}
