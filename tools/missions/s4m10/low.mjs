// The mast is folded down by cutting one beam, and each of the two feelers is made of a near piece and a far one: the plain low rig, 33 credits too dear for the coin of 180.
export const build = (b) => {
  b.cut(1, -6, 0, -10);
  b.beam(5, 3, 13, 3, 'steel'); b.beam(13, 3, 20, 3);
  b.beam(2, -2, 9, -2, 'steel'); b.beam(5, 3, 9, -2, 'steel'); b.beam(9, -2, 16, -2);
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.stuck && v.me.x > 2700, 70);
}
