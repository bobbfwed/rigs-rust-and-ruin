// A truss 560 long on six axles, its two ends turned up by 20: one or two axles may hang over a gap, the others carry.
export const build = (b) => {
  b.mirror((m) => {
    m.beam(2, 2, 14, 3, 'steel'); m.beam(14, 3, 28, 1, 'steel');
    m.beam(2, -2, 8, -5, 'steel'); m.beam(8, -5, 21, -5, 'steel');
    m.beam(2, 2, 8, -5, 'steel'); m.beam(8, -5, 14, 3, 'steel'); m.beam(14, 3, 21, -5, 'steel'); m.beam(21, -5, 28, 1, 'steel');
    m.part(2, 2, 'wheel'); m.part(14, 3, 'wheel'); m.part(28, 1, 'wheel');
  });
};
export function* play(me) {
  me.hold("right");
  yield* me.until((v) => v.me.x > 2400, 50);
  me.release();
}
