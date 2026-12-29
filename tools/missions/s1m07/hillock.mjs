// From the top of the hillock a cannon looks over the wall; two more of them make it quick.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'cannon'));
export function* play(me) {
  yield* me.driveTo(840);
  yield* me.shootAt('Neighbour', { shots: 30, secs: 85 });
}
