// A mast on the cart, high enough to touch the cog in passing. Timber is cheap; each side of it is braced.
export const build = (b) => {
  b.mirror((m) => { m.part(2, 2, 'wheel'); m.beam(2, -2, 0, -9); });
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 2040, 38);
  me.release('right');
}
