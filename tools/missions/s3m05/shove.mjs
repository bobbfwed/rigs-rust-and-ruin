// Four small wheels and a plate that swallows one shell: close up, and with luck the Anvil goes over the edge before it has loaded twice.
export const build = (b) => { b.part(2, 2, 'wheel'); b.part(-2, 2, 'wheel'); b.beam(2, -2, 4, -1, 'reactive'); b.beam(4, -1, 4, 3); b.beam(2, 0, 4, -1); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => !v.rig('Anvil'), 50);
}
