// The lamps while the Buzzard is still far or turns its back, with two mortars from where one begins; then the Buzzard.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'mortar'));
export function* play(me) {
  for (const n of ['lamp1', 'lamp2']) yield* me.shootAt(n, { shots: 4, secs: 16 });
  for (;;) {
    const v = me.see(), left = ['lamp1', 'lamp2'].filter((n) => !v.gone(n)), r = v.rig('Buzzard');
    if (left.length && (!r || r.hurt !== 'hurt' || r.y > 900)) yield* me.shootAt(left[0], { shots: 1, secs: 6 });
    yield* me.shootAt('Buzzard', { shots: 1, secs: 6 });
    yield* me.wait(0.05);
  }
}
