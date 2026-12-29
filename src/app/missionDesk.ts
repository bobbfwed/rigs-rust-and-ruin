// What the page keeps of the mission being played: which one it is, what every try at it came to, and what is written down
// of that in the campaign. No DOM and no session; the controller tells it what happens.

import { Campaign } from '../campaign';
import type { Recorded, SectionView } from '../campaign';
import type { KeyStore } from '../session/store';
import { memoryStore } from '../session/store';
import type { Room } from '../session/room';
import type { MissionResult } from '../sim/missions/types';
import type { BuildOp } from '../sim/types';

/** A try that is over. */
export interface Tried {
  id: string;
  /** `MatchState.round` of the building phase that follows it. */
  round: number;
  result: MissionResult;
  recorded: Recorded;
  /** All cogs of the mission by now. */
  cogs: number;
  /** The titles of the sections that these cogs have opened. */
  opened: string[];
}

/** A try that was given up sooner than this, in ticks, was none. */
const HARDLY = 120;

const openTitles = (sections: readonly SectionView[]): string[] => sections.filter(s => s.open && s.missions.length > 0).map(s => s.title);

export class MissionDesk {
  /** The mission being played, or null. */
  id: string | null = null;
  /** The last try at it, for the card. */
  last: Tried | null = null;
  /** Where tries are written down: the campaign, or a copy that is thrown away (a mission that is not open yet, by its address). */
  book: Campaign;
  /** What the battle that runs is fought with. */
  private build: readonly BuildOp[] = [];
  private seen = -1;

  constructor(private readonly campaign: Campaign, private readonly store: KeyStore) { this.book = campaign; }

  begin(id: string): void {
    this.id = id;
    this.last = null;
    this.build = [];
    this.seen = -1;
    this.campaign.refresh();
    this.book = this.campaign.isOpen(id) ? this.campaign : new Campaign(copyOf(this.store), this.campaign.ids);
  }
  end(): void { this.id = null; this.last = null; this.book = this.campaign; }

  /** The room has changed: a battle begins, or one is over and its result has come. */
  look(room: Room | null): void {
    const m = room?.match;
    if (!room || !m || m.mission === undefined || m.mission !== this.id) return;
    if (room.phase === 'battle') { this.build = room.battle?.plans[0]?.build ?? []; return; }
    if (!m.last || m.round === this.seen) return;
    this.seen = m.round;
    this.record(m.last, m.round);
  }

  /** The try is given up in the middle. (What was won by then is won, and what had hardly begun was no try.) */
  gaveUp(result: MissionResult): void {
    if (this.id !== null && (result.won || result.ticks >= HARDLY)) this.record(result, -1);
  }

  /** What the player has built, also without a try. */
  draft(build: readonly BuildOp[]): void { if (this.id !== null) this.book.saveDraft(this.id, build); }

  private record(result: MissionResult, round: number): void {
    const id = this.id!, before = openTitles(this.book.sections());
    const recorded = this.book.record(id, result, this.build);
    this.last = { id, round, result, recorded, cogs: this.book.mission(id).cogs, opened: openTitles(this.book.sections()).filter(t => !before.includes(t)) };
  }
}

/** The same content, in this page's memory only. */
function copyOf(store: KeyStore): KeyStore {
  const own = memoryStore(), touched = new Set<string>();
  return {
    get: k => (touched.has(k) ? own.get(k) : store.get(k)),
    set: (k, v) => { touched.add(k); own.set(k, v); },
    remove: k => { touched.add(k); own.remove(k); },
  };
}
