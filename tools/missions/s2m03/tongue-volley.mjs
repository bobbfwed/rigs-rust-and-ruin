// As with the gun it comes with, but two more at the root of the tongue: one volley at the right moment is enough.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'cannon'));
export function* play(me) {
  yield* me.driveTo(1240);
  const gone = () => me.see().gone('Sentry');
  const off = (v) => [2080, 2100, 2120, 2140].some((x) => { const y = v.ground(x, 560); return y === null || y > 650; });
  while (!gone() && !off(me.see())) {
    yield* me.aimAt({ x: 2095, y: 602 });
    yield* me.until((q) => q.me.ready >= 1, 6);
    // (Two seconds until it is there: it has to be on its way out, or just turning.)
    yield* me.until((q) => { const s = q.rig('Sentry'); return !s || (s.vx > 0 && s.x > 2010 && s.x < 2330) || (s.vx < 0 && s.x > 2330); }, 18);
    yield* me.shootAt({ x: 2095, y: 602 }, { shots: 1, secs: 6 });
  }
  yield* me.shootAt('Sentry', { shots: 25, secs: 60 });
}
