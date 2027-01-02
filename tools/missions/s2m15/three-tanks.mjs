// Three tanks: a rest on the rock in the air, back and up from there to the cog, and then one long slant down to the balcony.
export const build = (b) => { b.part(0, 2, 'thruster'); b.part(0, -2, 'tank'); b.part(-2, 0, 'tank'); b.part(2, 0, 'tank'); };
export function* play(me) {
  const go = function* (x, y, near = 70, secs = 9) { return yield* me.flyTo(x, y, { through: true, near, secs }); };
  yield* go(850, 2120); yield* go(1300, 1830); yield* me.land({ x: 1400, secs: 8 });
  yield* me.until((v) => v.me.fuel > v.me.fuelMost * 0.9, 22);
  yield* go(400, 200, 34, 14); yield* go(1900, 1250, 80, 14);
  yield* me.land({ x: 2060, secs: 12 });
  yield* me.wait(0.3);
  me.eject();
  me.hold('right');
  yield* me.until((v) => v.me.loose && v.me.x > 2165, 6);
  me.hold('up'); yield* me.wait(0.4); me.release('up');
  yield* me.until((v) => v.me.x > 2760, 9);
  me.release();
}
