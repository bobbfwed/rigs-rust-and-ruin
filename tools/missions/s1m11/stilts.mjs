// Long legs of steel, crossed, on big wheels: the Core stays dry all the way, and big wheels last longer in the water.
export const build = (b) => b.mirror((m) => {
  m.beam(2, 2, 5, 15, 'steel'); m.beam(-2, 2, 5, 15, 'steel'); m.part(5, 15, 'bigwheel');
});
export function* play(me) { yield* me.driveTo(2850, { secs: 50, hops: false }); }
