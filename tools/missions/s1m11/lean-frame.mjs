// Straight legs, one tie between the wheels, and one brace: what it takes, and nothing else.
export const build = (b) => {
  b.beam(-2, 2, -4, 15, 'steel'); b.beam(2, 2, 4, 15, 'steel'); b.beam(-4, 15, 4, 15, 'steel'); b.beam(-2, 2, 4, 15, 'steel');
  b.part(-4, 15, 'wheel'); b.part(4, 15, 'wheel');
};
export function* play(me) { yield* me.driveTo(2850, { secs: 50, hops: false }); }
