// Half a house on wheels: a wall of plate to the west, and from a mast a roof of plate that reaches out over Beacon.
export const build = (b) => {
  b.beam(2, 2, 5, 3, 'steel'); b.beam(2, 0, 5, 3, 'steel'); b.part(5, 3, 'wheel');
  b.beam(-2, 2, -8, 3, 'steel'); b.beam(-2, 0, -8, 3, 'steel'); b.part(-8, 3, 'wheel');
  // The wall.
  b.beam(-2, 0, -8, -1); b.beam(-2, -2, -8, -1); b.beam(-8, 3, -8, -1, 'plate'); b.beam(-2, -2, -8, -5); b.beam(-8, -1, -8, -5, 'plate');
  b.beam(-8, -5, -7, -9, 'plate'); b.beam(-2, -2, -7, -9);
  // The mast and the crane.
  b.beam(2, -2, 3, -9); b.beam(0, -2, 3, -9); b.beam(3, -9, 0, -10); b.beam(-2, -2, 0, -10);
  b.beam(0, -10, 5, -14); b.beam(3, -9, 5, -14); b.beam(3, -9, 10, -11); b.beam(10, -11, 5, -14);
  b.beam(5, -14, 13, -14); b.beam(10, -11, 13, -14);
  b.beam(-7, -9, 0, -10);
  // The roof.
  b.beam(10, -11, 14, -11, 'plate'); b.beam(13, -14, 14, -11); b.beam(14, -11, 17, -11, 'plate'); b.beam(13, -14, 17, -11);
};
export function* play(me) {
  yield* me.driveTo(1140, { hops: false, secs: 4 });
  me.hold('brace'); yield* me.wait(40);
}
