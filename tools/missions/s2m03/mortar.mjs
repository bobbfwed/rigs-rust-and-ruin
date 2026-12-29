// A mortar on one shoulder and a cannon on the other: its wide blasts forgive a wrong guess at where the foe will be.
export const build = (b) => { b.part(2, -4, "mortar"); b.part(-2, -4, "cannon"); };
export function* play(me) {
  yield* me.driveTo(1240);
  yield* me.shootAt('Sentry', { shots: 25, secs: 75 });
}
