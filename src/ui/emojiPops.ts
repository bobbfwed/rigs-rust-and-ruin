// The emoji of a public room, beside or over whoever sent them, for a moment. Counted by this page's own clock from when they arrived, so a
// page that comes late shows none of the old ones.

import type { ChatEntry, Room } from '../session/room';
import { isEmoji } from '../session/phrases';
import type { ChatOnTheWay } from '../session/shownRoom';
import { landed, onTheWay, saidIn } from '../session/shownRoom';

export const POP_MS = 4000;
export interface Pop { seat: number; text: string; id: number; until: number }

const NONE: readonly ChatEntry[] = [];

export class EmojiPops {
  private code = '';
  private last = 0;
  /** The chat as it was looked at last. */
  private seen: readonly ChatEntry[] = NONE;
  /** This player's own messages on their way to the host, with the number of their emoji. The host's copy of one is no second emoji. */
  private early = new Map<string, { e: ChatOnTheWay; id: number }>();
  private count = 0;
  /** What shows now, one for each seat at most. */
  pops: Pop[] = [];

  /** Looks at the chat; true when something else shows than before. */
  look(room: Room | null, muted: boolean, now: number): boolean {
    const chat = room?.public ? room.chat : NONE, code = room?.code ?? '';
    const was = this.pops.length;
    let fresh = false;
    if (code !== this.code || chat !== this.seen) {
      const other = code !== this.code;
      if (other) { this.code = code; this.pops = []; this.early.clear(); }
      this.seen = chat;
      // (After a hand-over the numbers may begin a little earlier again.)
      const said = saidIn(chat), ahead = chat.filter(onTheWay), news = other ? [] : said.filter(e => e.id > this.last);
      this.last = said.at(-1)?.id ?? 0;
      const gone = [...this.early.values()].filter(g => !ahead.some(e => e.key === g.e.key));
      const came = landed(gone.map(g => g.e), news), kept = new Set(came.values());
      for (const g of gone) {
        this.early.delete(g.e.key);
        // Refused: it was never said.
        if (!kept.has(g.e) && this.pops.some(p => p.id === g.id)) { this.pops = this.pops.filter(p => p.id !== g.id); fresh = true; }
      }
      for (const e of [...news, ...ahead]) {
        if (came.has(e) || (onTheWay(e) && this.early.has(e.key))) continue;
        // (Numbers below zero, so that none of the host's is among them.)
        const id = onTheWay(e) ? --this.count : e.id;
        if (onTheWay(e)) this.early.set(e.key, { e, id });
        if (other || muted || e.seat === null || !isEmoji(e.say)) continue;
        this.pops = [...this.pops.filter(p => p.seat !== e.seat), { seat: e.seat, text: e.text, id, until: now + POP_MS }];
        fresh = true;
      }
    }
    if (this.pops.length && (muted || this.pops.some(p => p.until <= now))) this.pops = muted ? [] : this.pops.filter(p => p.until > now);
    return fresh || was !== this.pops.length;
  }
  of(seat: number): string | null { return this.pops.find(p => p.seat === seat)?.text ?? null; }
}
