// One thruster and nothing else, on the bare cradle with its wheels.
const strip = (b) => b.mirror((m) => { m.cut(0, -5, 2, -4); m.cut(2, -4, 4, -1); m.cut(4, -1, 4, 3); m.cut(4, -1, 2, 0); m.cut(4, -1, 2, -2); m.cut(2, -4, 2, -2); m.cut(2, -4, 0, -2); m.cut(0, -5, 0, -2); });
export const build = (b) => { strip(b); b.part(0, 2, 'thruster'); };
/** Over each wall: up beside it, as far out as it takes, and in over its rim. */
const WAY = [
  [[370, 2700], [660, 2710]], [[920, 2320], [1190, 2330]], [[1220, 2150], [1220, 1920], [1700, 1930]],
  [[1940, 1550], [2290, 1560]], [[2520, 1170], [2830, 1190]], [[3000, 790], [3280, 810], [3540, 830]],
];
const WALL = [500, 1050, 1600, 2150, 2700, 3150];
export function* play(me) {
  for (;;) {
    const v = me.see(), { x, y } = v.me, n = WALL.filter((w) => x > w - 30).length;
    if (n === 6 && y < 940) { yield* me.driveTo(3540, { secs: 6, hops: false }); yield* me.wait(0.3); continue; }
    // (In one of the ramps: on, up and out.)
    if (!v.clear(x, y - 70, x, y - 260)) { yield* me.driveTo(Math.min(x + 200, WALL[n - 1] + 430), { secs: 4, hops: false }); yield* me.wait(0.1); continue; }
    yield* me.until((q) => q.me.fuel > 150, 12);
    for (const [px, py] of WAY[n] ?? []) if (!(yield* me.flyTo(px, py, { through: true, near: 50, secs: 6 }))) break;
    yield* me.land({ secs: 8 });
    yield* me.wait(0.1);
  }
}
