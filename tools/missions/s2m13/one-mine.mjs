// The first rig, for nothing: touch the cog, back off, and let them gather under the mines. The moment is everything: a little too early and the last one is spared, a little too late and the clock has run out.
export const build = () => {};
export function* play(me) {
  const foes = () => { const v = me.see(); return v.rigs.filter((r) => !v.gone(r.name)); };
  me.hold('right');
  yield* me.until((v) => v.gone('cog1') || v.me.x > 2520, 8);
  me.release(); me.hold('left');
  yield* me.until((v) => v.me.x < 2440, 3);
  me.release();
  yield* me.aimAt('mine1', { angle: 18 });
  yield* me.until((v) => v.t > 10.9, 8);
  yield* me.shootAt('mine1', { shots: 1, secs: 3, angle: 18 });
  yield* me.wait(0.3);
  while (foes().length) {
    const x = me.see().me.x;
    yield* me.shootAt(foes().reduce((a, r) => (Math.abs(r.x - x) < Math.abs(a.x - x) ? r : a)).name, { shots: 1, secs: 6 });
    yield* me.wait(0.1);
  }
}
