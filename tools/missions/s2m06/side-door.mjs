// Over the cliff for the cog in the valley, and from there through the thin wall with the gun it came with.
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 2320, 25);
  me.release();
  yield* me.driveTo(2090, { secs: 6, hops: false });
  if (me.see().me.lying) { me.level(); yield* me.wait(1.5); }
  // One low, one high, till there is room for the rig.
  for (const y of [790, 762, 780]) yield* me.shootAt({ x: 1885, y }, { shots: 1, secs: 7 });
  for (let i = 0; i < 12; i++) {
    me.hold('left');
    yield* me.until((v) => v.me.x < 1790 || v.me.stuck, 4);
    me.release();
    if (me.see().me.x < 1800) return;
    yield* me.driveTo(2060, { secs: 4, hops: false });
    for (const y of i % 2 ? [795, 765] : [780, 745]) yield* me.shootAt({ x: 1885, y }, { shots: 1, secs: 7 });
  }
}
