// The slim lattice on the cradle, and a spike on top of it that takes the cog on the way.
export const build = (b) => {
  b.mirror((m) => { m.part(2, 2, 'wheel'); m.beam(2, -2, 1, -10); m.beam(1, -10, 1, -17); m.beam(1, -17, 0, -25); m.beam(1, -10, 0, -17); });
  b.beam(-2, -2, 1, -10); b.beam(-1, -10, 1, -10); b.beam(-1, -10, 1, -17); b.beam(-1, -17, 1, -17); b.beam(0, -25, 0, -32); b.beam(1, -17, 0, -32); b.beam(-1, -17, 0, -32);
  b.beam(0, -32, -1, -38); b.beam(0, -25, -1, -38);
  b.part(0, -32, 'scatter', 0);
};
export function* play(me) {
  yield* me.driveTo(1060);
  yield* me.wait(1);
  yield* me.shootAt('lamp1', { shots: 24, secs: 68, angle: -4 });
}
