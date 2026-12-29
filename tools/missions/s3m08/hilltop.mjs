// Three cannons on the hill below its round: the shells have the shortest way there.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'cannon'));
export function* play(me) {
  yield* me.driveTo(1470);
  for (;;) { yield* me.shootAt('Buzzard', { shots: 1, secs: 6 }); yield* me.wait(0.05); }
}
