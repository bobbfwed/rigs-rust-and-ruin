// For the clock: nobody shoots here, so the armour goes. A light rig on big wheels with a step of the engine, and a hop for each step of the incline.
export const build = (b) => {
  b.mirror((m) => { m.cut(4, -1, 4, 3); m.cut(2, -4, 4, -1); m.cut(0, -5, 2, -4); m.unpart(4, 3); m.part(4, 3, 'bigwheel'); });
  b.tune('engine');
};
/** Down the shaft: off the rim, off the first ledge, back off the second, and off the third. */
function* down(me) {
  me.hold('right');
  yield* me.until((v) => v.me.y > 1000, 14);
  yield* me.until((v) => v.me.onGround, 3);
  me.release('right'); me.hold('left');
  yield* me.until((v) => v.me.y > 1170, 6);
  me.release('left'); me.hold('right');
}
export function* play(me) {
  yield* down(me);
  for (const x of [3320, 3620, 3930]) {
    yield* me.until((v) => v.me.x > x && v.me.onGround, 30);
    yield* me.hop(100);
  }
  yield* me.until((v) => v.me.x > 4600, 60);
  me.release();
}
