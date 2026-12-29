// The bare cradle with its gun: from the first shelf the Lodger is shot, over the end of its own, and then the way up is free.
export const build = (b) => {
  b.unpart(0, -5);
  b.mirror((m) => { m.unpart(4, 3); m.cut(4, -1, 4, 3); m.cut(4, -1, 2, -4); m.cut(2, -4, 0, -5); m.cut(2, 2, 4, 3); m.cut(2, 0, 4, 3); m.cut(2, 0, 4, -1); m.cut(2, -2, 4, -1); m.cut(2, -2, 2, -4); m.cut(0, -2, 2, -4); });
  b.cut(0, -2, 0, -5);
  b.part(0, 2, 'thruster'); b.part(-2, -2, 'tank'); b.part(2, -2, 'cannon');
};
const REST = 0.7;
/** The shelves from below: their height, and on which side of the gap they lie. */
const SHELVES = [[1140, 1], [780, -1], [420, 1]], GAP = 880, OUT = 250;
export function* play(me) {
  while (me.see().me.flies) {
    const v = me.see(), { x, y, onGround, fuel, fuelMost, airSeconds } = v.me;
    const i = SHELVES.findIndex(([top, side]) => y > top - 100 && !(y < top && (x - GAP) * side > 20));
    if (i < 0 && x > 1130) { yield* me.land({ x: 1250 }); return; }
    if (i < 0) { yield* me.flyTo(1220, 260, { secs: 2, near: 60, through: true }); yield* me.wait(0.05); continue; }
    const [top, side] = SHELVES[i], past = GAP - side * OUT;
    // (Bumped into a shelf from below: let go, and drop away from it.)
    if (onGround && (v.ground(x, y) ?? 9999) > y + 70) { me.release(); yield* me.wait(0.4); }
    // Hardly any fuel left: down while there is some, and not only when there is none.
    else if (!onGround && airSeconds < 2.5 && Math.abs(x - GAP) > 60) yield* me.land();
    // Down on a shelf, for whatever reason: until the needle is up again, or the water is near.
    else if (onGround && fuel < fuelMost * REST && v.edge.floor > y + 150) { me.release(); yield* me.until((q) => !q.me.onGround || q.me.fuel >= q.me.fuelMost * 0.95 || q.edge.floor < y + 130, 14); }
    // On the first shelf, from where the gun looks over the end of the next one: until the Lodger is gone, or the water is near.
    else if (i === 1 && x > 850 && !v.gone('Lodger') && v.me.guns > 0 && v.edge.floor > 1240) {
      if (!onGround || Math.abs(x - 1250) > 90) { yield* me.flyTo(1250, 1030, { secs: 5, near: 50 }); yield* me.land({ x: 1250 }); } else yield* me.shootAt('Lodger', { shots: 1, secs: 6, angle: 60 });
    }
    // Halfway between two shelves over to the free side, and there up past the next one.
    else if ((past - x) * side < -80) yield* me.flyTo(past, top + 180, { secs: 4, near: 70, through: true });
    else yield* me.flyTo(past, top - 170, { secs: 4, near: 60, through: true });
    yield* me.wait(0.05);
  }
}
