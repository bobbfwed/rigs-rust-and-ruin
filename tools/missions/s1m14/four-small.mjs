// The first wheels stay, two more in front of and behind them, and stone for all four.
export const build = (b) => {
  b.mirror((m) => {
  m.beam(4, 3, 8, 3, 'timber'); m.beam(2, -2, 8, 3, 'timber'); m.part(8, 3, 'wheel');
  m.beam(2, -2, 5, -1, 'stone'); m.beam(2, 0, 5, -1, 'stone'); m.beam(5, -1, 4, 3, 'stone');
  m.beam(2, -2, 2, -5, 'stone'); m.beam(0, -2, 2, -5, 'stone'); m.beam(0, -5, 2, -5, 'stone'); m.beam(0, -2, 0, -5, 'stone');
  m.beam(2, -2, 5, -4, 'stone'); m.beam(2, -5, 5, -4, 'stone');
  });
};
// Hold the key until it goes over, then brake.
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.gone('Lump') || v.me.x > 1830, 55);
  me.release();
  yield* me.tap('left', 0.6);
}
