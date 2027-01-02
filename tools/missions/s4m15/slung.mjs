// The way under it: the cradle hangs between two big wheels beside it, so the whole rig is 47 high. Short, so that it drops into the hole.
export const build = (b) => {
  b.mirror((m) => {
    m.beam(2, -2, 4, 1, 'steel'); m.beam(2, 0, 4, 1, 'steel'); m.beam(2, 2, 4, 1, 'steel');
    m.part(4, 1, 'bigwheel');
  });
};
export function* play(me) { me.hold('right'); yield* me.until((v) => v.me.x > 3810, 80); me.release(); yield* me.wait(4); }
