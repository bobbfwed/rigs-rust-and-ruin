// Big wheels are on the roof before the second shell is in the air, and turn faster there. They keep to its near end, where the first shells come
// down: turning a hand's breadth further on costs ten seconds.
export const build = (b) => b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'bigwheel'); });
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1000, 15);
  for (let dir = 'left'; ; dir = dir === 'left' ? 'right' : 'left') {
    me.release(); me.hold(dir);
    yield* me.until((v) => (dir === 'left' ? v.me.x < 850 : v.me.x > 1000), 6);
  }
}
