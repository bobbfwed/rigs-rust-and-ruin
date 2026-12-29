// The leap on big wheels, through the cog; then back over the edge and down for the other one, and up the far wall.
export const build = (b) => b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); });
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 980, 15);
  yield* me.hop(100);
  yield* me.until((v) => v.me.onGround && v.me.x > 1500, 5);
  me.release();
  yield* me.wait(0.6);
  me.hold('left');
  yield* me.until((v) => v.gone('cog2') || v.me.x < 1200, 15);
  me.release();
  yield* me.until((v) => v.me.fuel > 150, 8);
  me.hold('right');
  for (let i = 0; i < 60 && me.see().me.x < 2300; i++) {
    if (Math.abs(me.see().me.vx) < 40 && me.see().me.fuel > 100) yield* me.hop(100);
    yield* me.wait(0.5);
  }
  yield* me.until((v) => v.me.x > 2540, 20);
  me.release();
}
