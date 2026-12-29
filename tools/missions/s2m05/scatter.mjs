// Everything above the cradle comes off, and a scattergun goes on its shoulder: mine after mine from afar, and the cogs in the shafts with a hop.
export const build = (b) => {
  b.cut(0, -5, 0, -2);
  b.mirror((m) => { m.cut(0, -5, -2, -4); m.cut(-2, -4, -4, -1); m.cut(-2, -4, -2, -2); m.cut(-2, -4, 0, -2); });
  b.part(4, -1, 'scatter', 0);
};
/** Over the pit: from far enough back, with enough fuel, and off the ground just before the brink. */
function* leap(me) {
  yield* me.driveTo(770, { secs: 8, hops: false });
  yield* me.until((v) => v.me.fuel > 110 && Math.abs(v.me.vx) < 20, 10);
  me.hold('right');
  yield* me.until((v) => v.me.x > 880, 4);
  yield* me.hop(100);
  yield* me.until((v) => (v.me.onGround && v.me.x > 1210) || v.me.y > 800, 3);
  me.release('right');
}
export function* play(me) {
  let over = false;
  const mines = () => me.see().things.filter((q) => q.t === 'mine' && q.x > me.see().me.x - 20).sort((a, c) => a.x - c.x);
  const cogs = () => me.see().things.filter((q) => q.t === 'cog');
  for (;;) {
    yield* me.wait(0.1);
    const [next] = mines(), x = me.see().me.x;
    const cog = cogs().find((c) => c.x < (next?.x ?? 9999) - 40 && c.x > x - 80);
    if (cog) {
      yield* me.driveTo(cog.x, { secs: 6, near: 15, hops: false });
      yield* me.until((v) => v.me.fuel > 100, 8);
      yield* me.hop(100);
      yield* me.wait(1);
      if (!cogs().some((c) => c.name === cog.name)) continue;
      yield* me.wait(0.5);
      continue;
    }
    if (!over && x < 1090 && (next?.x ?? 9999) > 1220) { yield* leap(me); over = true; continue; }
    if (!next) break;
    if (next.x - x > 330) { yield* me.driveTo(next.x - 290, { secs: 8, hops: false }); continue; }
    yield* me.shootAt(next.name, { shots: 1, secs: 6 });
  }
  yield* me.driveTo(2850, { secs: 20 });
}
