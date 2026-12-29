// Two mortars, made for shooting over things: each shell reaches wide.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'mortar'));
export function* play(me) {
  yield* me.driveTo(980);
  yield* me.shootAt('Neighbour', { shots: 30, secs: 85, lob: true });
}
