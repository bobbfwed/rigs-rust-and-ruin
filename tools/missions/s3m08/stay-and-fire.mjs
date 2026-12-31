// Two mortars, and not one step: it comes by low, right where one begins. The quickest way, if one of the first volleys sits.
export const build = (b) => { b.mirror((m) => m.part(2, -4, 'mortar')); };
export function* play(me) {
  for (;;) { yield* me.shootAt('Buzzard', { shots: 1, secs: 6 }); yield* me.wait(0.05); }
}
