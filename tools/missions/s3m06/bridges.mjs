// Two more cannons, and the first two volleys not at the gangs but at the near ends of the bridges they are on.
const near = (v) => [...v.rigs].sort((a, b) => Math.hypot(a.x - v.me.x, a.y - v.me.y) - Math.hypot(b.x - v.me.x, b.y - v.me.y))[0];
function* rest(me) {
  for (;;) {
    const v = me.see(), r = near(v);
    if (v.me.guns && r) yield* me.shootAt(r.name, { shots: 1, secs: 6 });
    yield* me.wait(0.1);
  }
}
/** The first gang on a bridge goes down with it: the shells are two seconds on their way. */
function* bridges(me) {
  yield* me.aimAt({ x: 2950, y: 704 });
  yield* me.until((v) => v.rigs.some((r) => r.x > 2960 && r.x < 3420), 7);
  yield* me.shootAt({ x: 2950, y: 704 }, { shots: 1, secs: 6 });
  yield* me.aimAt({ x: 1850, y: 704 });
  yield* me.until((v) => v.rigs.some((r) => r.x < 1840 && r.x > 1400), 5);
  yield* me.shootAt({ x: 1850, y: 704 }, { shots: 1, secs: 6 });
}
export const build = (b) => b.mirror((m) => m.part(2, -4, 'cannon'));
export function* play(me) {
  yield* bridges(me);
  yield* rest(me);
}
