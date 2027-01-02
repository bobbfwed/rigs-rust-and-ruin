// For the money: not one beam. Two wheels on the cradle, two tanks, and a hop whenever there is fuel: in the air it is dry. (A cliff: with one tank it is lost.)
export const build = (b) => { b.mirror((m) => m.part(2, 2, 'wheel')); b.part(0, -2, 'tank'); b.part(-2, -2, 'tank'); };
export function* play(me) {
  me.hold('right');
  while (me.see().me.x < 2760) {
    const { x, onGround, fuel } = me.see().me;
    if (x > 560 && onGround && fuel > 100) yield* me.hop(100);
    yield* me.wait(0.1);
  }
  me.release();
}
