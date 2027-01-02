// The same house goes west first, for the cog. On the way it stands in the path of the flat shells; Beacon bears the first one from above alone.
export const build = (b) => {
  const st = (...p) => b.beam(...p, 'steel'), pl = (...p) => b.beam(...p, 'plate');
  st(2, 2, 4, 3); st(2, 0, 4, 3); b.part(4, 3, 'wheel');
  st(-2, 2, -5, 3); st(-2, 0, -5, 3); b.part(-5, 3, 'wheel');
  // The wall.
  st(-2, 0, -5, -1); st(-2, -2, -5, -1); pl(-5, -1, -5, -5); st(-2, -2, -5, -5); pl(-5, -5, -4, -9); st(-2, -2, -4, -9);
  // The roof.
  st(2, -2, 3, -10); st(-4, -9, 3, -10); pl(3, -10, 9, -11); st(2, -2, 9, -11); pl(9, -11, 15, -11);
  st(3, -10, 9, -14); st(9, -11, 9, -14); st(9, -14, 15, -11);
};
export function* play(me) {
  me.hold('left');
  yield* me.until((v) => v.gone('cog2') || v.t > 9, 10);
  me.release();
  yield* me.driveTo(1145, { secs: 12 });
  me.hold('brace'); yield* me.wait(40);
}
