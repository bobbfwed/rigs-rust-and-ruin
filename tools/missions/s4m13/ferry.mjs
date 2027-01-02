// A flat ferry: a deck to both sides of the Core, flush with the road, on six wheels.
export const build = (b) => {
  b.mirror((m)=>{m.beam(2, -2, 2, -3, 'steel'); m.beam(2, -3, 6, -3, 'steel'); m.beam(6, -3, 10, -3, 'steel'); m.beam(10, -3, 12, -3, 'steel');
  m.beam(2, 2, 6, 2, 'steel'); m.beam(6, 2, 10, 2, 'steel'); m.beam(6, 2, 6, -3, 'steel'); m.beam(10, 2, 10, -3, 'steel');
  m.beam(6, 2, 10, -3, 'steel'); m.beam(2, 2, 6, -3, 'steel'); m.beam(10, 2, 12, -3, 'steel'); m.part(2, 2, 'wheel'); m.part(6, 2, 'wheel');
  m.part(10, 2, 'wheel'); }); b.beam(-2, -3, 2, -3, 'steel');
};
export function* play(me) {
  me.hold('brace');
  yield* me.until((v) => (v.rig('Rider')?.x ?? 0) > me.see().me.left + 44, 30); yield* me.wait(1.5);
  me.release(); me.hold('right'); yield* me.until((v) => v.me.stuck || v.me.right > 1898, 30); me.release(); yield* me.wait(0.2); me.hold('brace'); yield* me.wait(12);
}
