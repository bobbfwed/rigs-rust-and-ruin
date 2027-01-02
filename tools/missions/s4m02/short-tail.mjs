// Only the front is long and stiff; behind the Core one steel beam to a single axle, and a wheel on a cable. Steel where it is pushed together, cable and timber elsewhere.
// (Made for the 1100. A cliff: the long truss costs 1658.)
export const build = (b) => {
  b.beam(2, 2, 13, 4, 'cable'); b.beam(2, -2, 8, -6, 'steel'); b.beam(2, 2, 8, -6, 'steel'); b.beam(8, -6, 13, 4, 'steel');
  b.beam(8, -6, 18, -4, 'steel'); b.beam(13, 4, 18, -4); b.beam(13, 4, 26, -2); b.beam(18, -4, 26, -2);
  b.beam(-2, -2, -9, -2, 'steel'); b.beam(-2, 2, -9, -2); b.beam(-9, -2, -20, 4, 'steel'); b.beam(-2, 2, -20, 4, 'cable');
  b.beam(-9, -2, -18, -3, 'cable'); b.beam(-18, -3, -21, -3, 'cable');
  b.part(2, 2, 'wheel'); b.part(13, 4, 'wheel'); b.part(26, -2, 'wheel'); b.part(-20, 4, 'wheel'); b.part(-21, -3, 'wheel');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 2400, 50);
  me.release();
}
