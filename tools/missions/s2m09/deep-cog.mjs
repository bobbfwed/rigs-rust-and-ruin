// The best engine money can buy, the plates off, and hops wherever the land is level: there before the water, down right beside the jetty, and out.
export const build = (b) => {
  for (const s of [-1, 1]) { b.cut(4 * s, -1, 4 * s, 3); b.cut(2 * s, -4, 4 * s, -1); b.cut(0, -5, 2 * s, -4); }
  b.unpart(0, -5); b.cut(0, -5, 0, -2);
  b.tune('engine'); b.tune('engine');
};
export function* play(me) {
  me.hold('right');
  for (const x of [230, 1240]) { yield* me.until((v) => v.me.x > x, 12); yield* me.hop(100); }
  // Off the end of the jetty slowly, to come down right beside it.
  yield* me.until((v) => v.me.x > 3000, 30);
  me.release('right');
  yield* me.wait(0.35);
  me.hold('right');
  yield* me.until((v) => v.me.y > 700, 3);
  if (!me.see().gone('cog2')) { me.release('right'); me.hold('left'); yield* me.until((v) => v.gone('cog2'), 1.5); me.release('left'); me.hold('right'); }
  yield* me.until((v) => v.me.x > 4200, 40);
  me.release();
}
