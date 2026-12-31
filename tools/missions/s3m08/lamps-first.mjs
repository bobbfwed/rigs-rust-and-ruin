// Two mortars on the bluff: at the lamps while the Buzzard is far, at the Buzzard when it is near.
export const build = (b) => { b.mirror((m) => m.part(2, -4, 'mortar')); };
export function* play(me) {
  yield* me.driveTo(500);
  for (;;) {
    const v = me.see(), r = v.rig('Buzzard'), left = ['lamp1', 'lamp2'].filter((n) => !v.gone(n));
    if (!r) return;
    if (left.length && Math.hypot(r.x - v.me.x, r.y - v.me.y) > 700) yield* me.shootAt(left[0], { shots: 1, secs: 6 });
    else yield* me.shootAt('Buzzard', { shots: 1, secs: 6 });
    yield* me.wait(0.05);
  }
}
