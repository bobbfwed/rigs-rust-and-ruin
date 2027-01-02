// The cheapest that does it: big wheels, and the stone only down beside the Core. The same stone on top would tip it back off its front wheel.
export const build = (b) => {
  b.mirror((m) => {
  m.unpart(4, 3); m.part(4, 3, 'bigwheel');
  m.beam(2, -2, 5, -1, 'stone'); m.beam(2, 0, 5, -1, 'stone'); m.beam(5, -1, 4, 3, 'stone');
  });
};
// Hold the key until it goes over, then brake.
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.gone('Lump') || v.me.x > 1830, 55);
  me.release();
  yield* me.tap('left', 0.6);
}
