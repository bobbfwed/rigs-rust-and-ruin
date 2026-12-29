// Two big wheels roll high enough over the second hill to touch the cog; the rest as with the plain cart.
export const build = (b) => { b.unpart(4, 3); b.unpart(-4, 3); b.part(4, 3, 'bigwheel'); b.part(-4, 3, 'bigwheel'); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1420, 20);
  me.release();
  yield* me.wait(0.3);
  for (let i = 0; i < 2; i++) {
    const v = me.see(), a = v.rig('Anvil');
    if (!a) return;
    me.aim(Math.atan2(v.me.y - a.y, a.x - v.me.x) * 180 / Math.PI, 100);
    yield* me.wait(0.6);
  }
  me.overcharge();
}
