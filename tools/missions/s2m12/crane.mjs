// One thruster and a tank on the bare cradle with its wheels. From the broken place in the second ramp it goes straight up to the cog under the crane, and around the arm.
const strip = (b) => b.mirror((m) => { m.cut(0, -5, 2, -4); m.cut(2, -4, 4, -1); m.cut(4, -1, 4, 3); m.cut(4, -1, 2, 0); m.cut(4, -1, 2, -2); m.cut(2, -4, 2, -2); m.cut(2, -4, 0, -2); m.cut(0, -5, 0, -2); });
export const build = (b) => { strip(b); b.part(0, 2, 'thruster'); b.part(0, -2, 'tank'); };
export function* play(me) {
  const fuel = function* (n) { if (me.see().me.onGround && me.see().me.fuel < n) { me.release(); yield* me.until((v) => v.me.fuel > n || !v.me.onGround, 9); } };
  const go = function* (...way) { for (const [x, y] of way) if (!(yield* me.flyTo(x, y, { through: true, near: 50, secs: 6 }))) return false; return true; };
  for (;;) {
    const v = me.see(), { x, y } = v.me;
    if (x > 3130 && y < 1130) yield* me.driveTo(3540, { secs: 8, hops: false });
    else if (x > 2660 && y < 1310) {
      yield* fuel(190);
      if (yield* go([3000, 790], [3280, 810])) yield* me.land({ secs: 4 });
    } else if (x > 2130 && x < 2700 && y >= 1700) {
      me.hold('left'); yield* me.until((q) => q.me.x < 2090, 3); me.release();
    } else if (x > 2540 && y < 1480) {
      // On the balcony: out from under the rim first.
      yield* fuel(150);
      if (yield* go([2530, 1380], [2530, 1170], [2830, 1190])) yield* me.land({ secs: 4 });
    } else if (x > 2130 && y < 1700) {
      yield* fuel(190);
      if (yield* go([2530, 1170], [2830, 1190])) { me.hold('right'); yield* me.until((q) => q.me.onGround || q.me.x > 2960, 2); me.release(); }
    } else if (x > 1310 && x < 2200 && (y < 2040 || x > 2020)) {
      if (x > 1950) yield* go([1910, 1950]); else yield* fuel(200);
      if (yield* go([1930, 1550], [2290, 1560])) { me.hold('right'); yield* me.until((q) => q.me.onGround || q.me.x > 2380, 2); me.release(); }
    } else if (x > 1240 && x < 1475 && y > 2500) {
      yield* me.driveTo(1390, { secs: 3, hops: false });
      yield* fuel(70);
      yield* fuel(250);
      if (yield* go([1360, 2400], [1350, 2140], [1270, 2080], [1280, 1950], [1700, 1950])) yield* me.land({ secs: 4 });
    } else {
      me.hold('right');
      yield* me.until((q) => q.me.stuck || (q.me.x > 1350 && q.me.x < 1440) || q.me.x > 2010, 4);
      me.release();
      if (me.see().me.stuck) yield* me.driveTo(x - 60, { secs: 2, hops: false });
    }
    yield* me.wait(0.05);
  }
}
