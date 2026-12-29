// Three mortars beside the mouth, standing still: fast enough, or dead.
export const build = (b) => { b.part(-4, -1, 'mortar', 80); b.part(4, -1, 'mortar', 80); b.part(-2, -4, 'mortar', 80); };
export function* play(me) {
  yield* me.driveTo(1430, { hops: false });
  yield* me.shootAt('Mole', { shots: 20, secs: 80, angle: 78 });
}
