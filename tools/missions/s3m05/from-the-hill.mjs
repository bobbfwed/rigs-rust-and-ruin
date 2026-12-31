// The beam from the top of the second hill, over the Hammer into the Anvil; and the Hammer, alone, is shoved over the edge.
export const build = (b) => { b.part(2, 2, 'wheel'); b.part(-2, 2, 'wheel'); b.beam(2, -2, 4, 0, 'plate'); b.beam(4, 0, 4, 3, 'plate'); b.beam(2, 0, 4, 0, 'steel'); };
export function* play(me) {
  yield* me.wait(Math.random());
  me.hold('right');
  yield* me.until((v) => v.me.x > 1160, 20);
  me.release();
  yield* me.wait(0.3);
  for (let i = 0; i < 3; i++) {
    const v = me.see(), a = v.rig('Anvil'); if (!a) break;
    me.aim(Math.atan2(v.me.y - a.y, a.x - v.me.x) * 180 / Math.PI, 100);
    yield* me.wait(0.6);
  }
  me.overcharge();
  yield* me.wait(0.8);
  me.hold('right');
  yield* me.until((v) => !v.rig('Hammer') || v.me.x > 1650, 40);
  me.release();
}
