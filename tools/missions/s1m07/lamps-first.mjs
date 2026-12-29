// Three cannons on the hillock: both lamps while the foe still lives, then the foe.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'cannon'));
export function* play(me) {
  yield* me.driveTo(840);
  yield* me.shootAt('lamp1', { shots: 5, secs: 25 });
  yield* me.shootAt('lamp2', { shots: 5, secs: 25 });
  yield* me.shootAt('Neighbour', { shots: 30, secs: 85 });
}
