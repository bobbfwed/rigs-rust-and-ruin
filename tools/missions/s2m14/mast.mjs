// For the coin: no roof, only one plate on end that stops the flat shells, close to Beacon. What comes from above Beacon has to bear, and it does not always.
export const build = (b) => {
  b.mirror((m) => { m.beam(2, 2, 4, 4, 'steel'); m.beam(2, 0, 4, 4, 'steel'); m.part(4, 4, 'wheel'); });
  b.beam(-2, -2, -2, -7, 'plate'); b.beam(2, -2, -2, -7, 'steel');
};
export function* play(me) { yield* me.driveTo(1145, { hops: false, secs: 4, near: 10 }); me.hold('brace'); yield* me.wait(40); }
