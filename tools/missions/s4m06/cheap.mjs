// For the money (made for it, a cliff: the plain cranes cost 1250 and more): timber, one wheel at the back, and a front foot that just slides.
export const build = (b) => {
  b.beam(-2, 2, -10, 1, 'timber'); b.beam(-2, -2, -10, 1, 'timber'); b.beam(-10, 1, -11, -3, 'steel'); b.beam(-2, -2, -11, -3, 'timber');
  b.beam(-10, 1, -17, 12, 'timber'); b.beam(-10, 1, -16, 5, 'timber'); b.beam(-11, -3, -16, 5, 'cable'); b.beam(-16, 5, -21, 13, 'timber');
  b.beam(-17, 12, -21, 13, 'steel'); b.beam(-21, 13, -13, 22, 'timber'); b.beam(-21, 13, -28, 22, 'steel'); b.beam(-13, 22, -24, 21, 'steel');
  b.beam(-24, 21, -28, 22, 'stone'); b.beam(-28, 22, -29, 18, 'stone'); b.beam(-21, 13, -26, 18, 'steel'); b.beam(-26, 18, -29, 18, 'stone');
  b.beam(-16, 5, -17, 12, 'cable');
  b.part(-28, 22, 'wheel');
};
export function* play(me) { me.hold('right'); yield* me.until((v) => v.me.x > 1255, 20); me.release(); yield* me.wait(1.5); for (let i = 0; i < 40; i++) { const x = me.see().me.x; if (x < 1312) yield* me.tap('right', 0.3); yield* me.wait(0.9); } }
