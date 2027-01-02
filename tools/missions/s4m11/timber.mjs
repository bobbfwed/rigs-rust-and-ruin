// A frame of timber, one track under the cradle, a bare foot that slides behind, and plate only where Pilgrim's Core is: 625. (A rig cog: the steel roof costs 1088.)
export const build = (b) => {
  b.part(2, 2, 'track'); b.beam(-2, 2, -12, 3); b.beam(-2, -2, -12, 3); b.beam(-2, -2, -12, -7); b.beam(-12, 3, -12, -7);
  b.beam(-12, -7, -16, -5); b.beam(-12, 3, -16, -5); b.beam(-12, -7, -16, -8); b.beam(-16, -5, -16, -8);
  b.beam(-16, -8, -20, -8, 'plate'); b.beam(-16, -5, -20, -8, 'plate'); b.beam(-20, -8, -24, -8, 'plate');
  b.beam(-16, -5, -20, -5, 'plate'); b.beam(-20, -5, -20, -8); b.beam(-20, -5, -24, -8, 'plate');
};
export function* play(me) { me.hold('right'); yield* me.until((v) => v.me.x > 3720, 60); me.release(); yield* me.wait(30); }
