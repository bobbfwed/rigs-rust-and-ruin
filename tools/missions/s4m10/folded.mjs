// One beam of the mast is cut, so that the tank hangs beside the Core: then the rig passes below the two mines at the roof, and two feelers are enough. (Made for the coin, and the cheapest found: two searches of 1,100 steps made it no cheaper.)
export const build = (b) => {
  b.cut(1, -6, 0, -10);
  b.beam(5, 3, 13, 0, 'steel'); b.beam(2, -2, 9, -2, 'steel'); b.beam(5, 3, 9, -2, 'steel');
};
export function* play(me) {
  me.hold("right");
  yield* me.until((v) => v.me.stuck && v.me.x > 2700, 70);
}
