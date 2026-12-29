// Mortars on the bluff: their shells need not hit, they only have to go off near it.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'mortar'));
export function* play(me) {
  yield* me.driveTo(500);
  for (;;) { yield* me.shootAt('Buzzard', { shots: 1, secs: 6 }); yield* me.wait(0.05); }
}
