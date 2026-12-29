// The light cart takes off at full speed and leans nearly all the way.
export const build = (b) => {
  b.unpart(0, -5); b.cut(0, -5, 0, -2);
  b.mirror((m) => { m.cut(-4, -1, -4, 3); m.cut(-2, -4, -4, -1); m.cut(0, -5, -2, -4); m.cut(-4, -1, -2, 0); m.cut(-2, -2, -4, -1); m.cut(-2, -4, -2, -2); m.cut(-2, -4, 0, -2); });
  b.part(0, -2, 'thruster');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 700, 10);
  me.hold('up');
  yield* me.until((v) => v.me.y < 600, 3);
  me.release('right');
  me.hold('leanr');
  yield* me.until((v) => v.me.vx > 280, 2);
  me.release();
  yield* me.flyTo(1950, 570, { through: true, near: 70, secs: 12 });
  yield* me.land({ x: 2120, secs: 8 });
  yield* me.driveTo(2150);
}
