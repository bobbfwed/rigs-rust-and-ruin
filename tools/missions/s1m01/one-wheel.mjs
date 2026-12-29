// A single wheel under the middle, and a thin mast: the least money for all of it.
export const build = (b) => { b.part(0, 2, 'wheel'); b.mirror((m) => m.beam(2, -2, 0, -7)); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1680, 28);
  me.release('right');
}
