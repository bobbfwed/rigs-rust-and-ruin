// A lattice of timber on two wheels, 300 high: what one builds first once the plain pole has folded.
export const build = (b) => {
  b.mirror((m) => { m.beam(2, 2, 9, 3); m.beam(2, -2, 9, 3); m.part(9, 3, 'wheel'); m.beam(2, -2, 2, -9); m.beam(9, 3, 2, -9); m.beam(2, -9, 1, -16); m.beam(1, -16, 1, -23); m.beam(1, -23, 0, -30);  });
  b.beam(-2, -2, 2, -9); b.beam(-2, -9, 2, -9); b.beam(-2, -9, 1, -16); b.beam(-1, -16, 1, -16); b.beam(-1, -16, 1, -23); b.beam(-1, -23, 1, -23);
  b.part(0, -30, 'scatter', 0);
};
export function* play(me) {
  yield* me.driveTo(1060);
  yield* me.wait(1);
  yield* me.shootAt("lamp1", { shots: 24, secs: 68, angle: -4 });
}
