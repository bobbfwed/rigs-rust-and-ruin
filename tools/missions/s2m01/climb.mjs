// Down into the chasm for the cog, and out on the far side on big wheels.
export const build = (b) => b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); });
export function* play(me) {
  yield* me.driveTo(1130);
  me.hold('right');
  yield* me.until((v) => v.me.y > 1150, 8);
  yield* me.wait(1);
  if (!me.see().gone('cog2')) { yield* me.driveTo(1230, { secs: 5 }); }
  yield* me.until((v) => v.me.fuel > 150, 6);
  me.hold('right');
  for (let i = 0; i < 60 && me.see().me.x < 2300; i++) {
    if (Math.abs(me.see().me.vx) < 40 && me.see().me.fuel > 100) yield* me.hop(100);
    yield* me.wait(0.5);
  }
  yield* me.until((v) => v.me.x > 2540, 20);
  me.release();
}
