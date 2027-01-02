// Down into the valley before they are there, back over the hill to the other end, and only then the fight, from behind the hill. Big wheels: on the small ones it does not get out of the valley in time, and the bare cradle cannot push the friend aside.
const foe = (v) => v.rigs.filter((r) => ["Hook", "Cross"].includes(r.name)).sort((p, q) => Math.abs(p.x - v.me.x) - Math.abs(q.x - v.me.x))[0];
function* fight(me) { for (let n = 0; n < 80 && me.see().me.guns; n++) { const e = foe(me.see()); if (!e) return; yield* me.shootAt(e.name, { shots: 1, secs: 5 }); yield* me.wait(0.05); } }
function* go(me, x, secs) {
  const side = x > me.see().me.x ? 1 : -1, end = me.see().t + secs;
  me.hold(side > 0 ? "right" : "left");
  while ((x - me.see().me.x) * side > 30 && me.see().t < end) { if (me.see().me.stuck) { yield* me.hop(100); yield* me.wait(0.4); } yield* me.wait(0.05); }
  me.release();
}
export const build = (b) => { b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); m.part(2, -4, 'mortar'); }); };
export function* play(me) {
  yield* go(me, 1830, 9);
  yield* go(me, 220, 20);
  yield* go(me, 900, 9);
  yield* fight(me);
}
