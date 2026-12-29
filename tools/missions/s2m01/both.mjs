// Gun and plates off, big wheels on: half a run-up for the high cog, down for the deep one, and so light a rig climbs out at once.
export const build = (b) => {
  b.unpart(0, -5); b.cut(0, -5, 0, -2);
  b.mirror((m) => { m.cut(-4, -1, -4, 3); m.cut(-2, -4, -4, -1); m.cut(0, -5, -2, -4); m.cut(-4, -1, -2, 0); m.cut(-2, -2, -4, -1); m.cut(-2, -4, -2, -2); m.cut(-2, -4, 0, -2); });
  b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); });
};
export function* play(me) {
  // Half way up the hill is enough for the cog, and not enough for the far side.
  me.hold('left');
  yield* me.until((v) => v.me.x < 860, 8);
  me.release();
  yield* me.wait(0.3);
  me.hold('right');
  yield* me.until((v) => v.me.vx > 20, 3);
  me.hold('up');
  yield* me.until((v) => v.me.x > 1050, 6);
  me.release('up');
  yield* me.until((v) => v.gone('cog1') || v.me.y > 700, 5);
  me.release();
  yield* me.until((v) => v.me.y > 1150, 8);
  yield* me.wait(1);
  if (!me.see().gone('cog2')) yield* me.driveTo(1230, { secs: 8 });
  yield* me.until((v) => v.me.fuel > 150, 8);
  me.hold('right');
  for (let i = 0; i < 90 && me.see().me.x < 2300; i++) {
    if (Math.abs(me.see().me.vx) < 40 && me.see().me.fuel > 100) yield* me.hop(100);
    yield* me.wait(0.5);
  }
  yield* me.until((v) => v.me.x > 2540, 20);
  me.release();
}
