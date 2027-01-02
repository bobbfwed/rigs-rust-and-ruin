// The flat rig with a stronger engine: it drives faster, and up the ramp without stopping.
export const build = (b) => {
  // (Whatever hangs on nothing any more comes off too, and its howitzers lie in stock.)
  b.cut(-2, -2, 2, -6); b.cut(-2, -2, -2, -6); b.cut(2, -2, 2, -6);
  for (const m of [1, -1]) {
    b.part(2 * m, 2, 'wheel'); b.part(2 * m, 0, 'howitzer', m > 0 ? 0 : 180);
    b.beam(2 * m, -2, 5 * m, 0, 'steel'); b.beam(2 * m, 2, 5 * m, 0, 'steel'); b.beam(2 * m, 2, 6 * m, 2, 'steel'); b.beam(5 * m, 0, 6 * m, 2, 'steel');
    b.part(5 * m, 0, 'howitzer', m > 0 ? 0 : 180); b.part(6 * m, 2, 'wheel');
  }
  b.tune('engine'); b.tune('engine'); b.part(0, 2, 'howitzer', 0); b.part(0, -2, 'howitzer', 0);
};
export function* play(me) { me.hold('right'); yield* me.until((v) => v.me.x > 2560, 40); me.release(); yield* me.wait(3); }
