// Two big wheels push the whole Anvil over the edge behind it, and roll high enough over the second hill to touch the cog.
export const build = (b) => { b.unpart(4, 3); b.unpart(-4, 3); b.part(4, 3, 'bigwheel'); b.part(-4, 3, 'bigwheel'); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => !v.rig('Anvil') || v.me.x > 1740, 50);
  me.release();
}
