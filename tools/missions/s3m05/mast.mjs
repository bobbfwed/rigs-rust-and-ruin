// A mast on the cart touches the cog in passing; then the same as with the plain one.
export const build = (b) => { b.beam(-2, -2, 0, -9); b.beam(2, -2, 0, -9); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => !v.rig('Hammer') || !v.rig('Anvil'), 40);
  me.release();
  yield* me.wait(0.2);
  for (let i = 0; i < 2; i++) {
    const v = me.see(), a = v.rig('Anvil') ?? v.rig('Hammer'); if (!a) return;
    me.aim(Math.atan2(v.me.y - a.y, a.x - v.me.x) * 180 / Math.PI, 100);
    yield* me.wait(0.6);
  }
  me.overcharge();
}
