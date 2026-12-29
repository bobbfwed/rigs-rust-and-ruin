// Two thrusters and a tank on the cradle and its wheels, more than it needs: straight up beside everything, faster than anybody can aim.
export const build = (b) => {
  b.unpart(0, -5);
  b.cut(0, -5, 0, -2);
  b.mirror((m) => {
    m.cut(4, -1, 4, 3); m.cut(2, -4, 4, -1); m.cut(0, -5, 2, -4);
    m.cut(2, -4, 2, -2); m.cut(2, -4, 0, -2); m.cut(4, -1, 2, 0); m.cut(2, -2, 4, -1);
  });
  b.mirror((m) => { m.part(2, 0, 'thruster'); });
  b.part(0, -2, 'tank');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 780, 6);
  me.release();
  yield* me.wait(0.6);
  me.hold('up');
  yield* me.wait(0.3);
 
  yield* me.until((v) => v.me.y < 900 || v.me.dry, 8);
  yield* me.until((v) => v.me.y < 420 || v.me.dry, 8);
  me.release();
  yield* me.flyTo(1080, 230, { secs: 8, through: true });
  yield* me.flyTo(1330, 260, { secs: 8, through: true });
  yield* me.land({ x: 1400 });
}
