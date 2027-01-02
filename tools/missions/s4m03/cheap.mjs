// Two small wheels and four short beams: six howitzers on the cradle, one on a stub on each side. Where the wheels give up on the ramp, it hops. A rig cog: who keeps the outriggers and four wheels pays three times as much.
export const build = (b) => {
  // (Whatever hangs on nothing any more comes off too, and its howitzers lie in stock.)
  b.cut(-2, -2, 2, -6); b.cut(-2, -2, -2, -6); b.cut(2, -2, 2, -6);
  for (const m of [1, -1]) { b.part(2 * m, 2, 'wheel'); b.part(2 * m, 0, 'howitzer', m > 0 ? 0 : 180); b.beam(2 * m, -2, 4 * m, -1, 'timber'); b.beam(2 * m, 0, 4 * m, -1, 'timber'); b.part(4 * m, -1, 'howitzer', m > 0 ? 0 : 180); }
  b.part(0, 2, 'howitzer', 0); b.part(0, -2, 'howitzer', 0);
};
export function* play(me) { me.hold('right'); for (let i = 0; i < 300; i++) { const v = me.see().me; if (v.x > 2560) break; if (v.x > 1900 && (v.stuck || v.vx < 15) && v.fuel > 95) yield* me.hop(100); yield* me.wait(0.2); } me.release(); yield* me.wait(3); }
