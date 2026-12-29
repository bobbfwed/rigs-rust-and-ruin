// The same crane, everything at once and as soon as it hangs over the mouth.
export const build = (b) => {
  const boom = (mat) => { b.beam(4, -1, 10, -5, mat); b.beam(2, -4, 10, -8, mat); b.beam(10, -5, 10, -8, mat); b.beam(2, -4, 10, -5, mat); b.beam(10, -5, 18, -9, mat); b.beam(10, -8, 18, -9, mat); };
  boom('timber'); b.part(18,-9,'mortar',270); b.part(10,-5,'scatter',270); b.beam(-4,-1,-10,-3,'steel'); b.beam(-2,-4,-10,-3,'steel');
};
export function* play(me) {
  yield* me.driveTo(1360, { hops: false });
  for (let i = 0; i < 12 && me.see().me.x < 1450 - 12; i++) { yield* me.tap("right", 0.25); yield* me.wait(0.35); }
  me.hold('brace');
  me.aim(270, 90); yield* me.wait(0.6);
  for (let i = 0; i < 40 && me.see().rig('Mole'); i++) {
    yield* me.until((v) => v.me.ready >= 1, 6);
    yield* me.tap('fire');
    yield* me.wait(0.5);
    me.aim(270, 90);
  }
}
