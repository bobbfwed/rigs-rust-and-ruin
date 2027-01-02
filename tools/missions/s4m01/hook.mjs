// A mast of timber on the Core, as high as the hook of the crane, on a limb of steel, with stone in the tail. (Made for the cog below the hook.)
export const build = (b) => {
  b.beam(-2, 2, -10, 3, 'steel'); b.beam(-10, 3, -18, 3, 'steel'); b.beam(-2, -2, -10, 3, 'steel');
  b.beam(-18, 3, -18, -6, 'steel'); b.beam(-10, 3, -18, -6, 'steel'); b.beam(-2, -2, -18, -6, 'cable');
  b.beam(-18, 3, -24, 3, 'steel'); b.beam(-24, 3, -30, 3, 'steel'); b.beam(-18, -6, -24, 3, 'steel'); b.beam(-18, -6, -30, 3, 'cable');
  for (const [x, y, u, v] of [[-30, 3, -30, -2], [-30, -2, -27, -2], [-27, -2, -30, 3], [-27, -2, -24, 3], [-30, -2, -28, -6], [-28, -6, -27, -2], [-28, -6, -30, -9], [-30, -9, -30, -6], [-30, -6, -28, -6], [-30, -6, -30, -2], [-27, -2, -24, -6], [-24, -6, -28, -6]]) b.beam(x, y, u, v, 'stone');
  b.beam(-2, -2, 0, -10); b.beam(2, -2, 0, -10); b.beam(0, -10, 0, -18); b.beam(-2, -2, 0, -18); 
  b.part(-18, 3, 'bigwheel'); b.part(-30, 3, 'wheel');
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
