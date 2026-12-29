// Two mortars beside the cannon: first the one in the hole, from above, then the one on the needle.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'mortar'));
export function* play(me) {
  yield* me.driveTo(1750);
  yield* me.shootAt('Hard Place', { shots: 20, secs: 50, lob: true });
  yield* me.driveTo(1250);
  yield* me.shootAt('Rock', { shots: 20, secs: 60 });
}
