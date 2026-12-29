// Both cogs before the gangs are over their bridges: the right mine with a shell, the left one is somebody else's bad luck. Then the fight, with mortars.
const near = (v) => [...v.rigs].sort((a, b) => Math.hypot(a.x - v.me.x, a.y - v.me.y) - Math.hypot(b.x - v.me.x, b.y - v.me.y))[0];
export const build = (b) => { b.mirror((m) => m.part(2, -4, 'mortar')); };
export function* play(me) {
  yield* me.shootAt('mine2', { shots: 1, secs: 5 });
  yield* me.driveTo(2680, { secs: 6 });
  me.hold('left');
  yield* me.until((v) => v.me.x < 2330 && !v.thing('mine1'), 7);
  yield* me.driveTo(2120, { secs: 5 });
  yield* me.driveTo(2380, { secs: 5 });
  for (;;) {
    const v = me.see(), r = near(v);
    if (r && v.me.guns) yield* me.shootAt(r.name, { shots: 1, secs: 6 });
    yield* me.wait(0.1);
  }
}
