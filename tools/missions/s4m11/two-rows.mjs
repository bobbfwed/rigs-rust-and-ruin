// Two rows of short plates with plate between them, and no steel under the open sky: each pellet stops at the second one, and the hits are shared out. It comes through whole about every second time.
export const build = (b) => {
  b.part(2, 2, 'wheel'); b.beam(-2, 2, -12, 3, 'steel'); b.beam(-2, -2, -12, 3, 'steel'); b.part(-12, 3, 'track');
  b.beam(-2, -2, -11, -7, 'steel'); b.beam(-12, 3, -11, -7, 'steel'); b.beam(-12, 3, -16, -5, 'steel'); b.beam(-11, -7, -16, -5, 'steel');
  const up = [-14, -16, -18, -20, -22, -24], low = [-16, -19, -22, -25];
  b.beam(-11, -7, -14, -8, 'plate'); for (let i = 1; i < up.length; i++) b.beam(up[i - 1], -8, up[i], -8, 'plate');
  for (let i = 1; i < low.length; i++) b.beam(low[i - 1], -5, low[i], -5, 'plate');
  for (const [x, y] of [[-16, -14], [-16, -16], [-16, -18], [-19, -18], [-19, -20], [-22, -20], [-22, -22], [-22, -24], [-25, -24]]) b.beam(x, -5, y, -8, 'plate');
};
export function* play(me) { me.hold('right'); yield* me.until((v) => v.me.x > 3720, 60); me.release(); yield* me.wait(30); }
