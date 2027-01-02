// From where one begins: three mortars, the first volley at the lamp, and then at whoever comes up out of the valley.
const foe = (v) => v.rigs.filter((r) => ["Hook", "Cross"].includes(r.name)).sort((p, q) => Math.abs(p.x - v.me.x) - Math.abs(q.x - v.me.x))[0];
function* fight(me) { for (let n = 0; n < 80 && me.see().me.guns; n++) { const e = foe(me.see()); if (!e) return; yield* me.shootAt(e.name, { shots: 1, secs: 5 }); yield* me.wait(0.05); } }
function* go(me, x, secs) {
  const side = x > me.see().me.x ? 1 : -1, end = me.see().t + secs;
  me.hold(side > 0 ? "right" : "left");
  while ((x - me.see().me.x) * side > 30 && me.see().t < end) { if (me.see().me.stuck) { yield* me.hop(100); yield* me.wait(0.4); } yield* me.wait(0.05); }
  me.release();
}
export const build = (b) => { b.mirror((m) => m.part(2, -4, 'mortar')); b.part(4, -1, 'mortar'); };
export function* play(me) {
  yield* me.shootAt('lamp1', { shots: 2, secs: 9 });
  yield* fight(me);
}
