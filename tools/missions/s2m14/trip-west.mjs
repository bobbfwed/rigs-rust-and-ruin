// The same house goes west first, for the cog, and comes back with what is left of it: Beacon bears two shells alone.
export const build = (b) => {
  b.beam(2, 2, 5, 3, 'steel'); b.beam(2, 0, 5, 3, 'steel'); b.part(5, 3, 'wheel');
  b.beam(-2, 2, -8, 3, 'steel'); b.beam(-2, 0, -8, 3, 'steel'); b.part(-8, 3, 'wheel');
  // The wall.
  b.beam(-2, 0, -8, -1); b.beam(-2, -2, -8, -1); b.beam(-8, 3, -8, -1, 'plate'); b.beam(-2, -2, -8, -5); b.beam(-8, -1, -8, -5, 'plate');
  b.beam(-8, -5, -7, -9, 'plate'); b.beam(-2, -2, -7, -9);
  // The mast and the crane.
  b.beam(2, -2, 3, -9); b.beam(0, -2, 3, -9); b.beam(3, -9, 0, -10); b.beam(-2, -2, 0, -10);
  b.beam(0, -10, 5, -15); b.beam(3, -9, 5, -15); b.beam(3, -9, 10, -11); b.beam(5, -15, 10, -11);
  b.beam(5, -15, 13, -16); b.beam(10, -11, 13, -16);
  b.beam(-7, -9, 0, -10);
  // The roof.
  b.beam(10, -11, 14, -11, 'plate'); b.beam(13, -16, 14, -11); b.beam(14, -11, 17, -11, 'plate'); b.beam(13, -16, 17, -11);
};
export function* play(me) {
  me.hold('left');
  yield* me.until((v) => v.gone('cog2') || v.t > 14, 15);
  me.release();
  yield* me.driveTo(1140, { secs: 12 });
  me.hold('brace'); yield* me.wait(40);
}
