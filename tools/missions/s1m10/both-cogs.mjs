// Two scatterguns. To the brink for the cog, and the needle from there; then over the rim, down for the other cog, and at arm's length.
export const build = (b) => b.mirror((m) => m.part(2, -4, 'scatter'));
export function* play(me) {
  yield* me.driveTo(730, { secs: 14 });
  for (let i = 0; i < 12 && !me.see().gone('Rock'); i++) {
    yield* me.shootAt({ x: 462, y: 712 }, { shots: 1, secs: 8 });
    yield* me.until((v) => v.gone('Rock'), 1);
  }
  yield* me.driveTo(2960, { secs: 30 });
  yield* me.shootAt('Hard Place', { shots: 10, secs: 40 });
}
