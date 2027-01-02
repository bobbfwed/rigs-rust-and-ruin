// The long truss with a mast of timber on the Core, held by two cables. (Made for the cog above the pier.)
export const build = (b) => {
  b.mirror((m) => {
    m.beam(2, 2, 14, 3, 'steel'); m.beam(14, 3, 28, 1, 'steel');
    m.beam(2, -2, 8, -5, 'steel'); m.beam(8, -5, 21, -5, 'steel');
    m.beam(2, 2, 8, -5, 'steel'); m.beam(8, -5, 14, 3, 'steel'); m.beam(14, 3, 21, -5, 'steel'); m.beam(21, -5, 28, 1, 'steel');
    m.part(2, 2, 'wheel'); m.part(14, 3, 'wheel'); m.part(28, 1, 'wheel');
  });
  b.beam(-2, -2, 0, -12); b.beam(2, -2, 0, -12); b.beam(0, -12, 0, -21); b.beam(-8, -5, 0, -21, 'cable'); b.beam(8, -5, 0, -21, 'cable');
};
export function* play(me) {
  me.hold("right");
  yield* me.until((v) => v.me.x > 2400, 50);
  me.release();
}
