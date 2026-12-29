// Big wheels: through the ditch and through the scrap, both cogs on the way.
export const build = (b) => b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); });
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1870, 25);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 4230, 30);
  me.release();
}
