// A strip of timber triangles, each joint held by the two before it, and not even wheels: it creeps to the wall in thirteen seconds. (Made for the 430. A cliff: the usual lattice costs half as much again.)
export const build = (b) => {
  b.beam(-2, -2, -1, -9); b.beam(2, -2, -1, -9); b.beam(2, -2, 1, -15); b.beam(-1, -9, 1, -15); b.beam(-1, -9, -1, -21); b.beam(1, -15, -1, -21); b.beam(1, -15, 1, -26); b.beam(-1, -21, 1, -26); b.beam(-1, -21, 0, -31); b.beam(1, -26, 0, -31);
   b.part(0, -31, 'scatter', 0);
};
export function* play(me) {
  yield* me.driveTo(1060);
  yield* me.wait(1);
  yield* me.shootAt("lamp1", { shots: 24, secs: 68, angle: -4 });
}
