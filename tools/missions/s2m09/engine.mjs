// Two steps of a better engine, straight on, and through the last dip before the water is over the wheels.
export const build = (b) => { b.tune('engine'); b.tune('engine'); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 4200, 48);
  me.release();
}
