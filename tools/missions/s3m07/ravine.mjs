// One track behind is grip enough for the far side of the ravine. The mine down there goes first.
export const build = (b) => { b.beam(-5, 4, -8, 4, 'steel'); b.beam(-5, -1, -8, 4, 'steel'); b.part(-8, 4, 'track'); };
export function* play(me) {
  yield* me.driveTo(1450);
  yield* me.shootAt('mine2', { shots: 3, secs: 14 });
  me.hold('right');
  for (;;) {
    yield* me.wait(1);
    if (me.see().me.x > 2350) { me.release('right'); return; }
    if (me.see().me.stuck) { yield* me.hop(100); yield* me.wait(1.5); }
  }
}
