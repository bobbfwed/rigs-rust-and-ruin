// For the cogs: to the west end at once, before the storm has it. Back behind the friend to shoot one of the two, and into the valley for the other cog while only one foe is left. On big wheels.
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
  yield* go(me, 220, 9);
  yield* go(me, 1000, 9);
  for (let n = 0; n < 40 && me.see().me.guns; n++) { const v = me.see(), left = v.rigs.filter((r) => ["Hook", "Cross"].includes(r.name)); if (left.length < 2 || v.t > 45) break; yield* me.shootAt(foe(v).name, { shots: 1, secs: 5 }); yield* me.wait(0.05); }
  yield* go(me, 1740, 9);
  yield* fight(me);
}
