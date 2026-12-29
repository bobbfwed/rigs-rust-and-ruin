// The run between two volleys with a small mast on top, just so high that it still fits the drain: it touches the cog over the hump.
export const build = (b) => { b.unpart(0, -4); b.cut(-2, -2, 0, -4); b.cut(2, -2, 0, -4); b.part(2, 0, 'scatter', 0); b.beam(-2, -2, 0, -3); b.beam(2, -2, 0, -3); };
export function* play(me) {
  const shells = (v) => v.shells.filter((s) => !s.mine).length;
  me.hold('right'); yield* me.until((v) => v.me.x > 910, 20); me.release(); yield* me.wait(0.5);
  for (let i = 0; i < 14 && !me.see().clear(1395, 905, 1440, 905); i++) {
    const v = me.see(); me.aim(Math.atan2(v.me.y - 868 + [0, 8, -8, 14][i % 4], 1414 - v.me.x - 20) * 180 / Math.PI, 100);
    yield* me.wait(0.6); yield* me.until((v) => v.me.ready >= 1, 5); yield* me.tap('fire'); yield* me.wait(0.8);
  }
  yield* me.driveTo(1000, { hops: false });
  for (let i = 0; i < 12 && shells(me.see()) === 0; i++) { yield* me.tap('right', 0.12); yield* me.wait(0.25); }
  const t = me.see().t; me.hold('left'); yield* me.until((v) => v.me.x < 930, 1.6); me.release();
  yield* me.until((v) => v.t > t + 1.5, 3);
  me.hold('right'); yield* me.until((v) => v.me.x > 2290, 40); me.release();
}
