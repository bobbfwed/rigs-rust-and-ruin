// The recent chat lines shown on the main screen while the chat is closed (chatDock.ts draws them).
// Per device and in memory only; pure (no DOM; the clock is passed in), so the rules are tested in
// Vitest.
//
// - A message from someone else that arrives on this device while the chat is closed becomes a
//   line, shown for FEED_MS from its arrival (this device's clock, never the host's time stamp).
//   Which messages arrived is ChatUnread.observe's answer: the first room this device sees is
//   history (joining, reloading), and own messages never count.
// - At most `max` lines at once (FEED_MAX_PHONE on a phone, FEED_MAX_DESK elsewhere), newest last;
//   a new line over the limit sends the oldest away early, for good.
// - Opening the chat empties the feed (those messages are read now), and nothing enters it while
//   the chat is open. Muted on this device: no lines at all.

import type { ChatEntry } from './room';

/** How long a line stays, from its arrival on this device. */
export const FEED_MS = 30_000;
/** Most lines at once on a phone... */
export const FEED_MAX_PHONE = 3;
/** ...and on a larger screen. */
export const FEED_MAX_DESK = 5;

export interface FeedLine {
  /** Unique per line on this device (ids can repeat when a room is reloaded behind this device). */
  readonly key: number;
  readonly entry: ChatEntry;
  /** This device's clock when it arrived. */
  readonly arrived: number;
}

export class ChatFeed {
  private lines: FeedLine[] = [];
  private nextKey = 1;
  private open = false;
  private muted = false;

  constructor(private readonly lifeMs: number = FEED_MS) {}

  /**
   * Messages that just arrived on this device and were sent by someone else (ChatUnread.observe),
   * oldest first. Each becomes a line, unless the chat is open or muted; beyond `max` the oldest go.
   */
  arrive(fresh: readonly ChatEntry[], now: number, max: number): void {
    if (this.open || this.muted || fresh.length === 0) return;
    for (const entry of fresh) this.lines.push({ key: this.nextKey++, entry, arrived: now });
    this.at(now, max);
  }

  /**
   * The lines on screen at `now`, oldest first: younger than the line life, and only the newest
   * `max`. Lines that are not returned have left for good.
   */
  at(now: number, max: number): readonly FeedLine[] {
    const live = this.lines.filter(l => now < l.arrived + this.lifeMs);
    this.lines = live.length > max ? live.slice(live.length - Math.max(0, max)) : live;
    return this.lines;
  }

  /** When the next line leaves (its arrival plus the line life), or null when the feed is empty. */
  nextChange(now: number, max: number): number | null {
    const lines = this.at(now, max);
    return lines.length === 0 ? null : Math.min(...lines.map(l => l.arrived + this.lifeMs));
  }

  /** The chat window opened (the feed empties, and stays empty while open) or closed. */
  setOpen(open: boolean): void {
    this.open = open;
    if (open) this.lines = [];
  }

  /** Muted on this device: the feed empties and stays empty until unmuted. */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.lines = [];
  }

  /** Forget every line (the player left the room, or another room began). */
  clear(): void {
    this.lines = [];
  }
}
