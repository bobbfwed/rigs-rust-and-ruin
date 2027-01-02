// One tank, and straight up from the yard: what is left of it brings the rig down to the rock or the plateau, where it rests for the last piece.
export const build = (b) => { b.part(0, 2, 'thruster'); b.part(0, -2, 'tank'); };
export function* play(me) {
  const go = function* (x, y, near = 70, secs = 9) { return yield* me.flyTo(x, y, { through: true, near, secs }); };
  yield* go(400, 200, 34, 22); yield* go(1000, 1500, 100, 12); yield* go(1350, 1820, 70, 8); yield* me.land({ x: 1400, secs: 8 });
  yield* me.until((v) => v.me.fuel > 140, 12);
  yield* go(1950, 1440); 
  yield* me.land({ x: 2060, secs: 12 });
  yield* me.wait(0.3);
  me.eject();
  me.hold('right');
  yield* me.until((v) => v.me.loose && v.me.x > 2165, 6);
  me.hold('up'); yield* me.wait(0.4); me.release('up');
  yield* me.until((v) => v.me.x > 2760, 9);
  me.release();
}
