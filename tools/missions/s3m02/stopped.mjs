// Straight in without a look at what hangs there; stopped by it, but behind the light, and shot free from arm's length.
export const build = (b) => { b.unpart(0, -4); b.cut(-2, -2, 0, -4); b.cut(2, -2, 0, -4); b.part(2, 0, 'cannon', 10); };
export function* play(me) {
  me.hold('right'); yield* me.until((v) => v.me.stuck, 20);
  for (let i = 0; i < 12 && me.see().me.x < 1500; i++) { me.aim([10, 40, -10, 25][i % 4], 100); yield* me.wait(0.5); yield* me.until((v) => v.me.ready >= 1, 6); yield* me.tap('fire'); yield* me.wait(1.2); }
  yield* me.until((v) => v.me.x > 2290, 40);
}
