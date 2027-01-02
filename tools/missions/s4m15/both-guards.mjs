// The same with a dome and a flak gun. (The dome alone is used up before the Overseer is, in half of the tries; no guard at all: never.)
export const build = (b) => {
  b.mirror((m) => {
    m.beam(2, 2, 9, 2, 'steel'); m.beam(9, 2, 17, 1, 'steel'); m.beam(2, -2, 6, -4, 'steel'); m.beam(6, -4, 13, -3, 'steel');
    m.beam(2, 2, 6, -4, 'steel'); m.beam(6, -4, 9, 2, 'steel'); m.beam(9, 2, 13, -3, 'steel'); m.beam(13, -3, 17, 1, 'steel');
    m.part(2, 2, 'wheel'); m.part(9, 2, 'wheel'); m.part(17, 1, 'wheel');
  });
  b.part(2, -2, 'dome'); b.part(-2, -2, 'flak');
};
export function* play(me) { me.hold('right'); yield* me.until((v) => v.me.x > 2270, 60); me.guard(true); yield* me.until((v) => v.me.x > 3810, 60); me.release(); yield* me.wait(4); }
