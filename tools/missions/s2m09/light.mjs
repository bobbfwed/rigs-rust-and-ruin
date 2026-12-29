// Plates and gun off, which makes the last bank easy, and a better engine for the first gap; the can on the jetty has the fuel for the second hop.
export const build = (b) => {
  for (const s of [-1, 1]) { b.cut(4 * s, -1, 4 * s, 3); b.cut(2 * s, -4, 4 * s, -1); b.cut(0, -5, 2 * s, -4); }
  b.unpart(0, -5); b.cut(0, -5, 0, -2);
  b.tune('engine');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 3150, 34);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 3800, 6);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 4550, 20);
  me.release();
}
