// The top way for its cog: the same truss with two sticks of timber 120 above the cradle.
export const build = (b) => {
  b.mirror((m) => {
    m.beam(2, 2, 14, 3, 'steel'); m.beam(14, 3, 28, 1, 'steel'); m.beam(2, -2, 8, -5, 'steel'); m.beam(8, -5, 21, -5, 'steel');
    m.beam(2, 2, 8, -5, 'steel'); m.beam(8, -5, 14, 3, 'steel'); m.beam(14, 3, 21, -5, 'steel'); m.beam(21, -5, 28, 1, 'steel');
    m.part(2, 2, 'wheel'); m.part(14, 3, 'wheel'); m.part(28, 1, 'wheel');
  });
  b.beam(2, -2, 0, -14, 'timber'); b.beam(-2, -2, 0, -14, 'timber');
};
export function* play(me) { me.hold('right'); yield* me.until((v) => v.me.x > 3810, 80); me.release(); yield* me.wait(4); }
