// Steel all over: a flat truss 520 long on six wheels, its two ends turned up by 20, so that they do not stand against the far edge of the hole.
export const build = (b) => {
  b.mirror((m) => {
    m.beam(2, 2, 8, 2, 'steel'); m.beam(8, 2, 16, 2, 'steel'); m.beam(16, 2, 26, 0, 'steel');
    m.beam(2, -2, 12, -2, 'steel'); m.beam(12, -2, 26, 0, 'steel');
    m.beam(2, -2, 8, 2, 'steel'); m.beam(8, 2, 12, -2, 'steel'); m.beam(12, -2, 16, 2, 'steel');
    m.part(8, 2, 'wheel'); m.part(16, 2, 'wheel'); m.part(26, 0, 'wheel');
  });
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 2420, 50);
  me.release();
}
