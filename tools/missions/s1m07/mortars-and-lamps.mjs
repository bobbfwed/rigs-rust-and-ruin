// Two mortars, and the fence stays up: over it at both lamps, then through the turf, while the neighbour cannot do a thing.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'mortar'));
export function* play(me) {
  yield* me.driveTo(800);
  yield* me.shootAt('lamp1', { shots: 6, secs: 30, lob: true });
  yield* me.shootAt('lamp2', { shots: 6, secs: 30, lob: true });
  yield* me.shootAt('Neighbour', { shots: 30, secs: 60, lob: true });
}
