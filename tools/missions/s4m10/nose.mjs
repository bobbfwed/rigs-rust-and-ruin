// A folded mast, and a long nose of steel behind two shoes of reactive plate: the shoes swallow the blasts, and the nose comes through whole and into the slot behind the flag. (Made for the cog in there. A cliff.)
export const build = (b) => {
  b.cut(1, -6, 0, -10);
  b.beam(5, 3, 11, 1, 'steel'); b.beam(2, 0, 11, 1, 'steel'); b.beam(2, -2, 11, -3, 'steel'); b.beam(2, 0, 11, -3, 'steel');
  b.beam(11, 1, 11, -3); b.beam(11, 1, 18, 1, 'steel'); b.beam(11, -3, 18, 1, 'steel');
  b.beam(18, 1, 19, 1, 'reactive'); b.beam(18, 1, 20, -2, 'reactive');
};
export function* play(me) {
  me.hold("right");
  yield* me.until((v) => v.me.stuck && v.me.x > 2700, 70);
}
