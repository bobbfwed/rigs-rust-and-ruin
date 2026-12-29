// Two mortars: high over the fence and through the turf. The neighbour never gets a shot.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'mortar'));
export function* play(me) {
  yield* me.driveTo(800);
  yield* me.shootAt('Neighbour', { shots: 30, secs: 85, lob: true });
}
