// A small mast on the cart, high enough to touch the cog in passing.
export const build = (b) => b.mirror((m) => { m.part(2, 2, 'wheel'); m.beam(2, -2, 0, -7); });
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1740, 28);
  me.release('right');
}
