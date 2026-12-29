// Three cannons at once: one of them hits.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'cannon'));
export function* play(me) {
  yield* me.driveTo(1240);
  yield* me.shootAt('Sentry', { shots: 25, secs: 75 });
}
