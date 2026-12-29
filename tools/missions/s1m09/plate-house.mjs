// Walls of plate far out on both sides: a shell that goes off out there does little to the Core.
export const build = (b) => {
  b.mirror((m) => {
    m.beam(2, -2, 6, -4, 'steel'); m.beam(2, 2, 7, 0, 'steel'); m.beam(2, 0, 7, 0, 'steel'); m.beam(2, 0, 6, -4, 'steel');
    m.beam(6, -4, 7, 0, 'plate'); m.beam(6, -4, 3, -6, 'plate'); m.beam(2, -2, 3, -6, 'steel');
  });
  b.beam(-3, -6, 3, -6);
};
export function* play(me) { me.hold('brace'); }
