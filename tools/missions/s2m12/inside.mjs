// One thruster on the bare cradle with its wheels: so low it fits into every ramp, so light that one is enough. Inside where the way is open, outside where it is not.
const strip = (b) => b.mirror((m) => { m.cut(0, -5, 2, -4); m.cut(2, -4, 4, -1); m.cut(4, -1, 4, 3); m.cut(4, -1, 2, 0); m.cut(4, -1, 2, -2); m.cut(2, -4, 2, -2); m.cut(2, -4, 0, -2); m.cut(0, -5, 0, -2); });
export const build = (b) => { strip(b); b.part(0, 2, 'thruster'); };
export function* play(me) {
  const fuel = function* (n) { if (me.see().me.onGround) { me.release(); yield* me.until((v) => v.me.fuel > n || !v.me.onGround, 9); } };
  const go = function* (...way) { for (const [x, y] of way) if (!(yield* me.flyTo(x, y, { through: true, near: 45, secs: 6 }))) return false; return true; };
  for (;;) {
    const v = me.see(), { x, y } = v.me;
    if (x > 3150 && y < 1130) yield* me.driveTo(3540, { secs: 8, hops: false });
    else if (x > 2660 && y < 1310) {
      // The sixth outside: its ramp begins so high up that it saves nothing.
      if (v.me.fuel < 140) { yield* me.driveTo(2960, { secs: 3, hops: false }); yield* fuel(130); }
      if (yield* go([3000, 790], [3280, 810])) yield* me.land({ secs: 6 });
    } else if (x > 2130 && x < 2700 && y >= 1700) {
      // Fallen into the fourth ramp, where the mines are: back out of it.
      me.hold('left'); yield* me.until((q) => q.me.x < 2090, 3); me.release();
    } else if (x > 2540 && y < 1480) {
      // On the balcony: out from under the rim first.
      yield* fuel(90);
      if (yield* go([2530, 1380], [2530, 1170], [2830, 1190])) yield* me.land({ secs: 4 });
    } else if (x > 2130 && y < 1700) {
      yield* fuel(130);
      if (yield* go([2530, 1170], [2830, 1190])) yield* me.land({ secs: 6 });
    } else if (x > 1590 && x < 2200 && (y < 2080 || x > 2020)) {
      // Out of the third ramp with a full needle: straight up, and out to the left around the mines.
      if (x > 1950) yield* go([1910, 1950]);
      else yield* fuel(130);
      if (yield* go([1930, 1550], [2290, 1560])) yield* me.land({ secs: 6 });
    } else if (x > 1240 && x < 1475 && y > 2500) {
      // The broken place in the second.
      yield* me.driveTo(1390, { secs: 4, hops: false });
      yield* fuel(70);
      if (yield* go([1390, 2400])) { yield* go([1570, 2360]); yield* me.land({ secs: 3 }); }
    } else {
      me.hold('right');
      yield* me.until((q) => q.me.stuck || (q.me.x > 1350 && q.me.x < 1440) || q.me.x > 2010, 4);
      me.release();
      if (me.see().me.stuck) yield* me.driveTo(x - 60, { secs: 2, hops: false });
    }
    yield* me.wait(0.1);
  }
}
