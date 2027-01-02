// No armour at all: nothing but timber, just enough of it that each shell bursts on a stick and not on Beacon.
export const build = (b) => {
  b.beam(2, 2, 4, 3); b.beam(2, 0, 4, 3); b.part(4, 3, 'wheel');
  b.beam(-2, 2, -6, 3); b.part(-6, 3, 'wheel');
  b.beam(-6, 3, -6, -1); b.beam(-2, -2, -6, -1);
  // The mast and the crane.
  b.beam(2, -2, 2, -8); b.beam(-2, -2, 2, -8); b.beam(-2, -2, -5, -8); b.beam(-5, -8, 2, -8);
  b.beam(2, -8, 9, -11); b.beam(2, -2, 9, -11); b.beam(2, -8, 7, -14); b.beam(9, -11, 7, -14);
  // The roof.
  b.beam(9, -11, 12, -11); b.beam(7, -14, 12, -11);
};
export function* play(me) { yield* me.driveTo(1140, { hops: false, secs: 4 }); me.hold('brace'); yield* me.wait(40); }
