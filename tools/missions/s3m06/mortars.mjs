// Two mortars beside the cannon: they make short work of whatever comes near, on one side and then on the other.
const near = (v) => [...v.rigs].sort((a, b) => Math.hypot(a.x - v.me.x, a.y - v.me.y) - Math.hypot(b.x - v.me.x, b.y - v.me.y))[0];
function* rest(me) {
  for (;;) {
    const v = me.see(), r = near(v);
    if (v.me.guns && r) yield* me.shootAt(r.name, { shots: 1, secs: 6 });
    yield* me.wait(0.1);
  }
}
export const build = (b) => b.mirror((m) => m.part(2, -4, 'mortar'));
export function* play(me) { yield* rest(me); }
