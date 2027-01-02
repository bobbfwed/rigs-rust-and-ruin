// One step of engine and big wheels, and the rest in stone: it is there a second and a half earlier, and hits it harder.
export const build = (b) => {
  b.tune('engine');
  b.mirror((m) => {
  m.unpart(4, 3); m.part(4, 3, 'bigwheel');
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
