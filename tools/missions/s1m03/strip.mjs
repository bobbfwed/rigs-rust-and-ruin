// Off with the gun and the plates: what is left is light enough.
export const build = (b) => {
  b.unpart(0, -5); b.cut(0, -5, 0, -2);
  b.mirror((m) => { m.cut(2, -4, 2, -2); m.cut(2, -4, 0, -2); m.cut(4, -1, 2, 0); m.cut(4, -1, 2, -2); m.cut(4, -1, 4, 3); });
};
export function* play(me) { yield* me.driveTo(2300, { secs: 55 }); }
