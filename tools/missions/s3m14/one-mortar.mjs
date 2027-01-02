// For the money: one mortar and nothing else. Behind the friend, which draws the fire, and every shell at the foe its cannon shoots at.
const foe = (v) => v.rigs.filter((r) => ["Hook", "Cross"].includes(r.name)).sort((p, q) => Math.abs(p.x - v.me.x) - Math.abs(q.x - v.me.x))[0];
function* fight(me) { for (let n = 0; n < 80 && me.see().me.guns; n++) { const e = foe(me.see()); if (!e) return; yield* me.shootAt(e.name, { shots: 1, secs: 5 }); yield* me.wait(0.05); } }
function* go(me, x, secs) {
  const side = x > me.see().me.x ? 1 : -1, end = me.see().t + secs;
  me.hold(side > 0 ? "right" : "left");
  while ((x - me.see().me.x) * side > 30 && me.see().t < end) { if (me.see().me.stuck) { yield* me.hop(100); yield* me.wait(0.4); } yield* me.wait(0.05); }
  me.release();
}
export const build = (b) => { b.part(2, -4, 'mortar'); };
export function* play(me) {
  yield* go(me, 900, 5);
  yield* fight(me);
}
