// Big wheels: over all of it without stopping.
export const build = (b) => b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); });
export function* play(me) { yield* me.driveTo(2300, { secs: 55 }); }
