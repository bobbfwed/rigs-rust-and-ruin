// First to the brink, where the one cog lies, and the needle from there; then into the hole for the other, and at the foe in it.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'cannon'));
export function* play(me) {
  yield* me.driveTo(730, { secs: 10 });
  for (let i = 0; i < 10 && !me.see().gone('Rock'); i++) {
    yield* me.shootAt({ x: 461, y: 715 }, { shots: 1, secs: 8 });
    if (i > 0) yield* me.until((v) => v.gone('Rock'), 1.5);
  }
  yield* me.driveTo(2360, { secs: 25 });
  yield* me.shootAt('Hard Place', { shots: 10, secs: 40 });
}
