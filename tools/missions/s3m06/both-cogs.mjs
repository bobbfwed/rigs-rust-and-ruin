// Both cogs before the gangs are there, over the brows of the hill and short of the mines, the left one first; then to the right end of the top, and the fight, with mortars.
const near = (v) => [...v.rigs].sort((a, b) => Math.hypot(a.x - v.me.x, a.y - v.me.y) - Math.hypot(b.x - v.me.x, b.y - v.me.y))[0];
export const build = (b) => b.mirror((m) => m.part(2, -4, 'mortar'));
export function* play(me) {
  yield* me.wait(Math.random() * 0.5);
  me.hold('left');
  yield* me.until((v) => !v.thing('cog1') || v.me.x < 2100, 9);
  me.release();
  me.hold('right');
  yield* me.until((v) => !v.thing('cog2') || v.me.x > 2700, 9);
  me.release();
  yield* me.driveTo(2480, { secs: 5 });
  for (;;) {
    const v = me.see(), r = near(v);
    if (r && v.me.guns) yield* me.shootAt(r.name, { shots: 1, secs: 6 });
    yield* me.wait(0.1);
  }
}
