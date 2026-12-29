// Up on the bluff with scatterguns, and down on its back when it comes by below. Without its tanks and thrusters it lies on the ground: then after it.
const far = (v) => { const r = v.rig('Buzzard'); return r ? Math.hypot(r.x - v.me.x, r.y - v.me.y) : 1e9; };
export const build = (b) => { b.unpart(0, -5); b.part(0, -5, 'scatter'); b.mirror((m) => { m.part(2, -4, 'scatter'); m.part(4, -1, 'scatter'); }); };
export function* play(me) {
  yield* me.driveTo(500);
  for (;;) {
    const v = me.see(), r = v.rig('Buzzard');
    if (!r) return;
    if (r.y > 900) { if (Math.abs(r.x - v.me.x) > 260) yield* me.driveTo(r.x + (v.me.x < r.x ? -180 : 180), { secs: 3 }); else yield* me.shootAt('Buzzard', { shots: 1, secs: 4 }); } else if (far(v) < 620) yield* me.shootAt('Buzzard', { shots: 1, secs: 3 });
    else yield* me.aimAt('Buzzard');
    yield* me.wait(0.05);
  }
}
