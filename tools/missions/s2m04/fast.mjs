// Two thrusters and a tank, off the edge at full speed and leaning all the way.
export const build = (b) => {
  b.unpart(0, -4); b.cut(0, -2, 0, -4);
  b.mirror((m) => { m.cut(2, -2, 0, -4); m.cut(2, -2, 4, -1); m.cut(2, 0, 4, -1); m.cut(4, 3, 4, -1); });
  b.mirror((m) => m.part(2, 2, 'thruster'));
  b.part(0, 2, 'tank');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 700, 10);
  me.hold('up');
  yield* me.until((v) => v.me.y < 580, 3);
  me.release('right');
  yield* me.flyTo(1900, 460, { through: true, near: 70, secs: 12 });
  yield* me.land({ x: 2060, secs: 8 });
  yield* me.driveTo(2150);
}
