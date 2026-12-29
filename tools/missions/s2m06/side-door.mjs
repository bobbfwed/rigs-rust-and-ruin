// Over the cliff for the cog in the valley, and from there with a drill through the wall: what hangs below the shaft falls out of the way.
export const build = (b) => { b.unpart(0, -5); b.part(0, -5, 'drill', 90); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.gone('cog3') || v.me.x > 2320, 25);
  me.release();
  for (let i = 0; i < 6; i++) {
    yield* me.driveTo(2200, { secs: 6, hops: false });
    if (me.see().me.lying) { me.level(); yield* me.wait(1.5); }
    for (const y of i % 2 ? [760, 710] : [735, 700]) {
      if (me.see().clear(1920, 780, 1790, 780) && me.see().clear(1920, 740, 1790, 740)) break;
      yield* me.shootAt({ x: 1896, y }, { shots: 1, secs: 8, angle: 58 });
    }
    me.hold('left');
    yield* me.until((v) => v.me.x < 1750 || v.me.stuck, 7);
    me.release();
    if (me.see().me.x < 1785) return;
  }
}
