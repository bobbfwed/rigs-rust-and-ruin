// A roof over two guns high up on the rig, straight in, and then only the guns, whenever one is loaded: no waiting, no beam. It takes long.
export const build = (b) => {
  b.part(-2, -4, 'scatter', 180); b.part(2, -4, 'scatter', 180); b.mirror((m) => { m.beam(4, -1, 5, -5); m.beam(2, -4, 5, -5); });
};
export function* play(me) {
  yield* me.wait(Math.random());
  me.hold('right');
  yield* me.until((v) => v.me.x > 1540, 14);
  me.release();
  while (me.see().rig('Mole')) {
    const v = me.see(), m = v.rig('Mole');
    me.aim((Math.atan2(v.me.y - 25 - m.y, m.x - v.me.x) * 180 / Math.PI + 360) % 360, 100);
    if (Math.hypot(m.x - v.me.x, m.y - v.me.y) < 250) me.hold('fire');
    yield* me.wait(0.25);
  }
}
