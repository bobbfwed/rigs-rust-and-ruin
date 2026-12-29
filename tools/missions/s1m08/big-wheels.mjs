// First toward the storm, for the cog behind the start. Big wheels then make up for it, and the hop over the hole is followed by none: the other cog lies below the gangway.
export const build = (b) => { b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); }); b.tune('engine'); };
export function* play(me) {
  me.hold('left');
  yield* me.until((v) => v.gone('cog1') || v.me.x < 120, 4);
  me.release('left'); me.hold('right');
  yield* me.until((v) => v.me.x > 1860, 25);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 4230, 30);
  me.release();
}
