// On big wheels up the slope, and then simply push it along until it is over the edge.
export const build = (b) => b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); });
export function* play(me) {
  yield* me.driveTo(1200);
  yield* me.until((v) => v.me.ready >= 1, 1);
  me.hold('right');
  yield* me.until((v) => v.me.x > 1540, 6);
  if (me.see().me.x < 1540) yield* me.hop(100);
  yield* me.until((v) => v.me.x > 1540, 6);
  // Never so far out that it goes down together with the other one.
  for (;;) {
    const v = me.see(), s = v.rig('Sentry');
    if (!s) break;
    if (s.y > 700 || v.me.x > 2330) { me.release('right'); me.hold('left'); yield* me.wait(1); me.release('left'); me.hold('right'); }
    yield* me.wait(0.05);
  }
  me.release();
}
