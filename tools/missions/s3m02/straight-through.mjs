// The same rig without waiting for a volley: straight through the light, and often hit.
export const build = (b) => { b.unpart(0, -4); b.cut(-2, -2, 0, -4); b.cut(2, -2, 0, -4); b.part(2, 0, 'scatter', 0); };
export function* play(me) {
  const shells = (v) => v.shells.filter((s) => !s.mine).length;
  me.hold('right'); yield* me.until((v) => v.me.x > 910, 20); me.release(); yield* me.wait(0.5);
  for (let i = 0; i < 14 && !me.see().clear(1395, 905, 1440, 905); i++) {
    const v = me.see(); me.aim(Math.atan2(v.me.y - 868 + [0, 8, -8, 14][i % 4], 1414 - v.me.x - 20) * 180 / Math.PI, 100);
    yield* me.wait(0.6); yield* me.until((v) => v.me.ready >= 1, 5); yield* me.tap('fire'); yield* me.wait(0.8);
  }
  me.hold('right'); yield* me.until((v) => v.me.x > 2290, 40); me.release();
}
