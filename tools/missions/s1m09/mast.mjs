// A cart with a mast on it: a hop below the high cog, and on without a rest.
export const build = (b) => b.mirror((m) => { m.beam(2, 2, 4, 3, 'steel'); m.beam(2, 0, 4, 3, 'steel'); m.part(4, 3, 'wheel'); m.beam(2, -2, 0, -11); });
export function* play(me) {
  yield* me.hop(100);
  let dir = 'left';
  for (;;) {
    me.release(); me.hold(dir);
    yield* me.until((v) => (dir === 'left' ? v.me.x < 900 : v.me.x > 1500), 8);
    dir = dir === 'left' ? 'right' : 'left';
  }
}
