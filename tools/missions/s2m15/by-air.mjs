// One thruster and a tank: over the walls and over the rock in one go, down onto the balcony, and the Core alone in at the upper door.
export const build = (b) => { b.part(0, 2, 'thruster'); b.part(0, -2, 'tank'); };
export function* play(me) {
  const go = function* (...way) { for (const [x, y] of way) yield* me.flyTo(x, y, { through: true, near: 70, secs: 9 }); };
  yield* go([850, 2120], [1400, 1780]);
  yield* go([1950, 1440]);
  yield* me.land({ x: 2060, secs: 8 });
  yield* me.wait(0.3);
  yield* inside(me);
}
/** From the balcony: in at the door, over the open chimney with one jump, and along the passage. */
function* inside(me) {
  me.eject();
  me.hold('right');
  yield* me.until((v) => v.me.loose && v.me.x > 2165, 6);
  me.hold('up'); yield* me.wait(0.4); me.release('up');
  yield* me.until((v) => v.me.x > 2760, 9);
  me.release();
}
