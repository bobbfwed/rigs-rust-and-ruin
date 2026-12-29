// A roof of plate over the friend: the mines are shot ahead, then the rig waits, takes it under the roof, and both go past the Eyes together.
export const build = (b) => {
  b.beam(-2, -4, -6, -7, 'steel'); b.beam(-4, -1, -6, -7, 'steel');
  b.beam(-2, -4, -4, -8, 'steel'); b.beam(-6, -7, -4, -8, 'steel');
  b.beam(-6, -7, -10, -8, 'plate'); b.beam(-4, -8, -8, -10, 'timber'); b.beam(-6, -7, -8, -10, 'timber'); b.beam(-10, -8, -8, -10, 'timber');
  b.beam(-10, -8, -14, -7, 'plate'); b.beam(-8, -10, -14, -7, 'timber');
};
export function* play(me) {
  yield* me.shootAt('mine1', { shots: 4, secs: 15 });
  yield* me.driveTo(1130, { secs: 6, near: 40 });
  yield* me.shootAt('mine2', { shots: 4, secs: 15 });
  yield* me.driveTo(1200, { secs: 3, near: 30, hops: false });
  // (From here on it only goes as fast as the friend pushes and follows.)
  for (const mine of ['mine3', 'mine4']) {
    yield* me.until((v) => v.rig('Pilgrim') === null || v.me.x - v.rig('Pilgrim').x < 100, 8);
    yield* me.shootAt(mine, { shots: 5, secs: 18 });
  }
  for (;;) {
    const v = me.see(), p = v.rig('Pilgrim');
    if (!p) break;
    if (v.me.x - p.x < 95 && v.me.x < 3540) me.hold('right'); else me.release('right');
    yield* me.wait(0.1);
  }
}
