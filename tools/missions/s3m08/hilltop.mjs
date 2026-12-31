// Two mortars and the cannon on the hill below its round: the shells have the shortest way there. (With three cannons it wins only now and then.)
export const build = (b) => b.mirror((m) => m.part(2, -4, 'mortar'));
export function* play(me) {
  yield* me.driveTo(1470);
  for (;;) { yield* me.shootAt('Buzzard', { shots: 1, secs: 6 }); yield* me.wait(0.05); }
}
