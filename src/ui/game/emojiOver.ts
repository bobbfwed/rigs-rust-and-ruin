// The emoji of a public room over the rigs of whoever sent them: a layer of its own over the picture, which takes no touch.

import type { AppController } from '../../app/controller';
import { chatMuted } from '../chat/mutePref';
import { h } from '../dom';
import { EmojiPops } from '../emojiPops';
import { COLORS } from '../icons';

/** Half the size of a bubble, and how far it stands over the rig. */
const HALF = 22, OVER = 14;

export class EmojiOver {
  readonly el = h('div', { class: 'emoji-over', attrs: { 'aria-hidden': 'true' } });
  private readonly pops = new EmojiPops();
  private readonly nodes = new Map<number, HTMLElement>();

  /** How far down the boxes at the top reach: all along, and at the right edge, where the small map may be. */
  private boxes = { all: 0, right: 0 };

  /** `boxes` measures; it is asked once for each emoji, not in every frame. */
  constructor(private readonly ctrl: AppController, private readonly measure: () => EmojiOver['boxes']) {}

  /** Every frame. `top` puts the middle of the upper edge of a seat's rig into `at`, in pixels of the screen; false: there is none. */
  frame(top: (seat: number, at: { x: number; y: number }) => boolean, W: number, H: number, pads: { l: number; t: number; r: number; b: number }): void {
    if (!this.ctrl.isPublic) return;
    const room = this.ctrl.room!;
    if (this.pops.look(room, chatMuted(), performance.now())) { this.boxes = this.measure(); this.renew(room.seats.map(s => COLORS[s.color])); }
    for (const p of this.pops.pops) {
      const el = this.nodes.get(p.id)!, at = this.at;
      el.hidden = !top(p.seat, at);
      if (el.hidden) continue;
      // (Out of view: at the edge nearest to it, and on a phone above the controls, which are at both sides.)
      const x = Math.max(pads.l + HALF, Math.min(W - pads.r - HALF, at.x)), low = x !== at.x && H < 520 ? H * 0.28 : H - pads.b - HALF;
      const roof = x < at.x ? this.boxes.right : this.boxes.all;
      const y = Math.max(pads.t + HALF, roof + 6 + HALF, Math.min(low, at.y - OVER - HALF));
      el.style.transform = `translate(${Math.round(x - HALF)}px, ${Math.round(y - HALF)}px)`;
    }
  }
  private readonly at = { x: 0, y: 0 };

  private renew(colors: readonly string[]): void {
    const keep = new Set(this.pops.pops.map(p => p.id));
    for (const [id, el] of this.nodes) if (!keep.has(id)) { el.remove(); this.nodes.delete(id); }
    for (const p of this.pops.pops) {
      if (this.nodes.has(p.id)) continue;
      const el = h('div', { class: 'emoji-pop', style: `--seat:${colors[p.seat] ?? '#fff'}`, attrs: { 'data-pop': String(p.seat) } }, h('span', { text: p.text }));
      this.nodes.set(p.id, el);
      this.el.append(el);
    }
  }
}
