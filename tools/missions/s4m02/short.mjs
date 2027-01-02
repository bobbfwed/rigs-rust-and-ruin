// As long as the widest hole and not a step longer, and light: two axles at the very ends, timber where it is pushed together, cable where it is pulled. (Made for the 450. A cliff: a first truss of timber costs 950.)
export const build = (b) => {
  b.beam(2, 2, 14, -1, 'cable'); b.beam(2, -2, 4, -3, 'timber'); b.beam(2, 2, 4, -3, 'timber'); b.beam(4, -3, 14, -1, 'timber');
  b.beam(-2, -2, -6, -2, 'timber'); b.beam(-2, 2, -6, -2, 'timber'); b.beam(-6, -2, -15, 3, 'timber'); b.beam(-2, 2, -15, 3, 'cable');
  b.part(14, -1, 'wheel'); b.part(-15, 3, 'wheel');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 2400, 50);
  me.release();
}
