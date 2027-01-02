// Three steel booms, for the road, the middle, and the roof. The upper and the lower one reach much further than the middle one: so no blast of theirs wears it down before its turn.
export const build = (b) => {
  b.beam(5, 3, 13, 2, 'steel'); b.beam(2, 0, 13, 2, 'steel'); b.beam(13, 2, 21, 2, 'steel'); b.beam(2, 0, 21, 2, 'cable');
  b.beam(0, -10, 13, -9, 'steel'); b.beam(1, -6, 13, -9, 'steel'); b.beam(13, -9, 21, -9, 'steel'); b.beam(0, -10, 21, -9, 'cable');
  b.beam(2, 0, 10, -3, 'steel'); b.beam(2, -2, 10, -3, 'steel');
};
export function* play(me) {
  me.hold("right");
  yield* me.until((v) => v.me.stuck && v.me.x > 2700, 70);
}
