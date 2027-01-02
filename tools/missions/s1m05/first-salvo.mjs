// Three cannons at the thin place of the ledge, from just outside the shed, and the first salvo while it still rolls: whoever stops first is most of a
// second too late for the clock. What does not hit then, the next one does.
export const build = (b) => { b.part(-2, -4, 'cannon'); b.part(2, -4, 'cannon'); };
export function* play(me) {
  me.aim(33, 91);
  me.hold('right');
  yield* me.until((v) => v.me.x > 610, 10);
  me.hold('fire'); yield* me.wait(0.15); me.release('fire');
  yield* me.until((v) => v.me.x > 700, 3);
  me.release();
  for (let i = 0; i < 8 && !me.see().gone('Duck'); i++) {
    me.aim(43, 88);
    yield* me.until((v) => v.me.ready === 1, 6);
    yield* me.wait(0.3);
    me.hold('fire'); yield* me.wait(0.2); me.release('fire');
    yield* me.wait(0.5);
  }
}
