// The first rig, its gun turned to the right, for nothing. Two traps are enough if each is sprung late: the mines over the road, and then those in the tunnel. What is left is fought from afar.
export const build = (b) => { b.unpart(0, -5); b.part(0, -5, 'cannon', 30); };
export function* play(me) {
  const foes = () => { const v = me.see(); return v.rigs.filter((r) => !v.gone(r.name)).sort((a, b) => a.x - b.x); };
  const fire = function* () { me.hold('fire'); yield* me.wait(0.1); me.release('fire'); yield* me.wait(0.6); };
  const trap = function* (stand, mine, from, to, secs) {
    yield* me.driveTo(stand, { hops: false, secs: 7 });
    yield* me.aimAt(mine);
    for (let t = 0; t < secs * 10; t++) { if (me.see().me.ready >= 1 && foes().some((r) => r.x > from && r.x < to)) break; yield* me.wait(0.1); }
    yield* fire();
  };
  yield* trap(2200, { x: 2500, y: 680 }, 2500, 2640, 8);
  yield* trap(1700, { x: 1950, y: 680 }, 1950, 2070, 15);
  while (foes().length) {
    const r = foes()[0], d = r.x - me.see().me.x;
    if (Math.abs(d) < 320 && me.see().me.x > 1480) { me.hold('left'); yield* me.until((q) => q.me.x < 1480 || (foes()[0]?.x ?? 9999) - q.me.x > 420, 4); me.release(); }
    yield* me.shootAt(r.name, { shots: 1, secs: 6 });
    yield* me.wait(0.1);
  }
}
