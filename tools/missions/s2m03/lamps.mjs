// Three cannons: a volley or two for each of the lamps, then the foe.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'cannon'));
export function* play(me) {
  yield* me.driveTo(1240);
  for (let i = 0; i < 3; i++) for (const l of ['lamp1', 'lamp2', 'lamp3']) if (!me.see().gone(l)) yield* me.shootAt(l, { shots: 2, secs: 9 });
  yield* me.shootAt('Sentry', { shots: 25, secs: 60 });
}
