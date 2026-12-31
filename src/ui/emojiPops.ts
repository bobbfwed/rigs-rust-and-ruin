// The emoji of a public room, beside or over whoever sent them, for a moment. Counted by this page's own clock from when they arrived, so a
// page that comes late shows none of the old ones.

import type { Room } from '../session/room';
import { isEmoji } from '../session/phrases';

export const POP_MS = 4000;
export interface Pop { seat: number; text: string; id: number; until: number }

export class EmojiPops {
  private code = '';
  private last = 0;
  /** What shows now, one for each seat at most. */
  pops: Pop[] = [];

  /** Looks at the chat; true when something else shows than before. */
  look(room: Room | null, muted: boolean, now: number): boolean {
    const chat = room?.public ? room.chat : [], newest = chat.at(-1)?.id ?? 0;
    const was = this.pops.length;
    let fresh = false;
    if (room?.code !== this.code) { this.code = room?.code ?? ''; this.pops = []; }
    // (After a hand-over the numbers may begin a little earlier again.)
    else if (newest > this.last && !muted) {
      for (const e of chat) {
        if (e.id <= this.last || e.seat === null || !isEmoji(e.say)) continue;
        this.pops = [...this.pops.filter(p => p.seat !== e.seat), { seat: e.seat, text: e.text, id: e.id, until: now + POP_MS }];
        fresh = true;
      }
    }
    this.last = newest;
    if (this.pops.length && (muted || this.pops.some(p => p.until <= now))) this.pops = muted ? [] : this.pops.filter(p => p.until > now);
    return fresh || was !== this.pops.length;
  }
  of(seat: number): string | null { return this.pops.find(p => p.seat === seat)?.text ?? null; }
}
