// Stone and gun off, two thrusters and a tank for them: the whole gulf in one flight, low and leaning.
export const build = (b) => {
  b.unpart(0, -4); b.cut(0, -2, 0, -4);
  b.mirror((m) => { m.cut(2, -2, 0, -4); m.cut(2, -2, 4, -1); m.cut(2, 0, 4, -1); m.cut(4, 3, 4, -1); });
  b.mirror((m) => m.part(2, 2, 'thruster'));
  b.part(0, 2, 'tank');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 700, 10);
  me.release();
  for (;;) {
    yield* me.wait(0.1);
    const { x, y, onGround, fuel } = me.see().me;
    if (x > 1760 && y < 600) { yield* me.driveTo(2150); continue; }
    if (onGround && fuel < 262) yield* me.until((v) => v.me.fuel > 262, 20);
    if (y > 850) yield* me.flyTo(x < 1300 ? 1050 : 1600, 560, { through: true, secs: 8 });
    yield* me.flyTo(1870, 480, { through: true, near: 60, secs: 14 });
    yield* me.land({ secs: 8 });
  }
}
