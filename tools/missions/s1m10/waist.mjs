// The needle has a waist of earth: shot through there, its head comes down, with everything on it. One more cannon, and the hole after that.
export const build = (b) => { b.part(2, -4, 'cannon'); };
function* cut(me) {
  for (let i = 0; i < 12 && !me.see().gone('Rock'); i++) {
    yield* me.shootAt({ x: 461, y: 715 }, { shots: 1, secs: 8 });
    if (i > 2) yield* me.until((v) => v.gone('Rock'), 1.5);
  }
}
export function* play(me) {
  yield* me.driveTo(900);
  yield* cut(me);
  yield* me.driveTo(1900);
  yield* me.shootAt('Hard Place', { shots: 20, secs: 60, lob: true });
}
