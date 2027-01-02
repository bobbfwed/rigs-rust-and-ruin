// The Core at the tip of a truss of steel, two wheels far behind it, and a pile of stone over the rear one. Heavy, dear, and sure.
export const build = (b) => {
  // the boom: two chords and a zigzag between them
  b.beam(-2, 2, -10, 3, 'steel'); b.beam(-10, 3, -19, 3, 'steel');
  b.beam(-2, -2, -10, -2, 'steel'); b.beam(-10, -2, -19, -2, 'steel');
  b.beam(-2, -2, -10, 3, 'steel'); b.beam(-10, -2, -10, 3, 'steel'); b.beam(-10, -2, -19, 3, 'steel'); b.beam(-19, -2, -19, 3, 'steel');
  // the tail, in short pieces
  b.beam(-19, 3, -23, 3, 'steel'); b.beam(-23, 3, -27, 3, 'steel'); b.beam(-27, 3, -30, 3, 'steel');
  b.beam(-19, -2, -23, -1, 'steel'); b.beam(-23, -1, -27, -1, 'steel'); b.beam(-27, -1, -30, -1, 'steel');
  b.beam(-19, 3, -23, -1, 'stone'); b.beam(-23, 3, -23, -1, 'stone'); b.beam(-23, 3, -27, -1, 'stone'); b.beam(-27, 3, -27, -1, 'stone'); b.beam(-27, 3, -30, -1, 'stone'); b.beam(-30, 3, -30, -1, 'stone');
  // more stone on top
  b.beam(-23, -1, -25, -5, 'stone'); b.beam(-27, -1, -25, -5, 'stone'); b.beam(-27, -1, -29, -5, 'stone'); b.beam(-30, -1, -29, -5, 'stone'); b.beam(-25, -5, -29, -5, 'stone');
  b.beam(-25, -5, -27, -9, 'stone'); b.beam(-29, -5, -27, -9, 'stone');
  b.part(-19, 3, 'wheel'); b.part(-30, 3, 'wheel');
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
