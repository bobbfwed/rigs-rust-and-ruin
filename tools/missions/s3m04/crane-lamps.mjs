// A crane: a boom over the mouth with a mortar at its end, which looks straight down, and a scattergun half way, which also reaches under the shoulder.
export const build = (b) => {
  b.beam(4, -1, 10, -5); b.beam(2, -4, 10, -8); b.beam(10, -5, 10, -8); b.beam(2, -4, 10, -5); b.beam(10, -5, 18, -9); b.beam(10, -8, 18, -9);
  b.part(18, -9, 'mortar', 270); b.part(10, -5, 'scatter', 270);
  // What keeps it from tipping forward.
  b.beam(-4, -1, -10, -3, 'steel'); b.beam(-2, -4, -10, -3, 'steel');
};
export function* play(me) {
  yield* me.driveTo(1390, { hops: false });
  for (let i = 0; i < 12 && me.see().me.x < 1438; i++) { yield* me.tap('right', 0.25); yield* me.wait(0.35); }
  me.hold('brace');
  // The lamps with the scattergun alone, then everything at once, straight down.
  me.gun(3);
  for (const name of ['lamp1', 'lamp2']) for (let i = 0; i < 4 && me.see().thing(name); i++) {
    const v = me.see(), at = v.thing(name);
    me.aim(360 - Math.atan2(at.y - (v.me.y - 45), at.x - (v.me.x + 100)) * 180 / Math.PI, 95);
    yield* me.wait(0.6);
    yield* me.until((v) => v.me.ready >= 1, 6);
    yield* me.tap('fire');
    yield* me.wait(2.3);
  }
  me.gun(0);
  for (let i = 0; i < 30 && me.see().rig('Mole'); i++) {
    me.aim(270, 90);
    yield* me.wait(0.6);
    yield* me.until((v) => v.me.ready >= 1, 6);
    yield* me.tap('fire');
    yield* me.wait(0.5);
  }
}
