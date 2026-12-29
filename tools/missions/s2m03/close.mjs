// On big wheels up the slope with two scatterguns, and at it from as near as it gets.
export const build = (b) => b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); m.part(2, -4, 'scatter'); });
export function* play(me) {
  yield* me.driveTo(1230);
  me.hold('right');
  yield* me.until((v) => v.me.x > 1560, 7);
  if (me.see().me.x < 1560) yield* me.hop(100);
  yield* me.until((v) => v.me.x > 1560, 6);
  me.release();
  while (!me.see().gone('Sentry')) {
    const s = me.see().rig('Sentry'), x = me.see().me.x;
    if (s && s.x - x > 420) { yield* me.until((v) => { const q = v.rig('Sentry'); return !q || q.x - v.me.x < 420; }, 8); }
    yield* me.shootAt('Sentry', { shots: 1, secs: 4 });
    yield* me.wait(0.1);
  }
}
