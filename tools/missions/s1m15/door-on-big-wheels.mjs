// The corner and the door on big wheels: less time under fire.
export const build = (b) => b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); });
/** Over the roof, through the ditch to the corner for the cog, back down, and against the door until a shell opens it. */
function* corner(me) {
  me.hold('right');
  yield* me.until((v) => v.gone('cog1') || v.me.x > 1960, 40);
  me.release(); me.hold('left');
  yield* me.until((v) => v.me.x < 1200, 60);
}
export const play = corner;
