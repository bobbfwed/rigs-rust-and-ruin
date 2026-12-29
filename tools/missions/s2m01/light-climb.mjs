// Nothing bought: gun and plates off, down into the chasm, and slowly up the far wall on the wheels one has, hop by hop.
export const build = (b) => {
  b.unpart(0, -5); b.cut(0, -5, 0, -2);
  b.mirror((m) => { m.cut(-4, -1, -4, 3); m.cut(-2, -4, -4, -1); m.cut(0, -5, -2, -4); m.cut(-4, -1, -2, 0); m.cut(-2, -2, -4, -1); m.cut(-2, -4, -2, -2); m.cut(-2, -4, 0, -2); });
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.y > 1050, 14);
  yield* me.wait(1.5);
  yield* me.until((v) => v.me.fuel > 150, 6);
  for (let i = 0; i < 80 && me.see().me.x < 2300; i++) {
    if (Math.abs(me.see().me.vx) < 40 && me.see().me.fuel > 100) yield* me.hop(100);
    yield* me.wait(0.5);
  }
  yield* me.until((v) => v.me.x > 2540, 20);
  me.release();
}
