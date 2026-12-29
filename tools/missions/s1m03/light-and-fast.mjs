// Light, on big wheels, and with a better engine: over all of it without stopping once.
export const build = (b) => {
  b.unpart(0, -5); b.cut(0, -5, 0, -2);
  b.mirror((m) => { m.cut(2, -4, 2, -2); m.cut(2, -4, 0, -2); m.cut(4, -1, 2, 0); m.cut(4, -1, 2, -2); m.cut(4, -1, 4, 3); });
  b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); });
  b.tune('engine');
};
export function* play(me) {
  me.hold('right');
  while (me.see().me.x < 1940 && me.see().left > 20) { if (me.see().me.stuck && me.see().me.x < 1800) yield* me.hop(70); yield* me.wait(0.2); }
  // (Straight out of the climb into the run-up. Only a needle that is too low is worth a stop.)
  if (me.see().me.fuel < 90) { me.release(); yield* me.driveTo(1880); yield* me.until((v) => v.me.fuel >= 110, 12); me.hold('right'); yield* me.until((v) => v.me.x > 1940, 5); }
  yield* me.hop();
  yield* me.until((v) => v.me.x > 2620, 8);
  me.release('right');
}
