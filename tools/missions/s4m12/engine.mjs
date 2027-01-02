// What the cheap truss saves goes into the engine, three steps of it. (Made for the clock. A cliff: two steps come half a second late, and for three a rig may cost no more than 980.)
export const build = (b) => {
  b.mirror((m) => {
    m.beam(2, 2, 13, 2, 'steel'); m.beam(2, -2, 13, 2, 'steel'); m.beam(13, 2, 24, 1);
    m.beam(2, -2, 13, -2); m.beam(13, -2, 24, 1); m.beam(13, 2, 13, -2);
    m.part(13, 2, 'wheel'); m.part(24, 1, 'wheel');
  });
  b.tune('engine'); b.tune('engine'); b.tune('engine');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 2420, 50);
  me.release();
}
