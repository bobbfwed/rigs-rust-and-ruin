// Tracks instead of wheels: slow, but they climb nearly anything. So first the hill on the left, then the ones on the right.
export const build = (b) => b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'track'); });
export function* play(me) { yield* me.driveTo(215, { secs: 25 }); yield* me.driveTo(2300, { secs: 45 }); }
