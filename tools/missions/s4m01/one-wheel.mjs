// One wheel, a limb of timber pushed together by cables, and a few blocks of stone: the rig keeps its balance by itself. (Made for the 400. A cliff: what has a second wheel costs more.)
export const build = (b) => {
  b.beam(-2, 2, -8, 5, 'timber'); b.beam(-8, 5, -20, 3, 'timber'); b.beam(-2, -2, -8, 5, 'timber'); b.beam(-20, 3, -25, -2, 'timber');
  b.beam(-8, 5, -25, -2, 'cable'); b.beam(-2, -2, -25, -2, 'cable'); b.beam(-20, 3, -23, 4, 'stone'); b.beam(-25, -2, -29, 2, 'stone');
  b.part(-20, 3, 'wheel');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1560, 20);
  me.release();
  yield* me.until((v) => Math.abs(v.me.vx) < 15, 3);
  // The last steps with short presses.
  for (let i = 0; i < 40; i++) {
    const v = me.see().me;
    if (v.x < 1675) yield* me.tap('right', 0.2); else if (v.x > 1695) yield* me.tap('left', 0.2);
    yield* me.wait(0.35);
  }
}
