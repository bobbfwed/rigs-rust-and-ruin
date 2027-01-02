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
  /** What the battle that runs is fought with, and which battle that is. */
  private build: readonly BuildOp[] | null = null;
  private battle = '';
  private seen = -1;
  /** The try that runs is won and written down already, although it is not over yet: what that brought, and what was open before it. */
  private early: { recorded: Recorded; before: string[] } | null = null;
  /** The kept build as it can still be built, if the mission has changed. As long as the player leaves it so, the kept one is not touched. */
  private patched: string | null = null;
  /** Told of every try that is over. `kept`: it was written down in the campaign. */
  onTried: ((t: Tried, kept: boolean) => void) | null = null;

  constructor(private readonly campaign: Campaign, private readonly store: KeyStore) { this.book = campaign; }

  begin(id: string): void {
    this.id = id;
    this.last = null;
    this.build = null;
    this.battle = '';
    this.seen = -1;
    this.early = null;
    this.patched = null;
    this.campaign.refresh();
    this.book = this.campaign.isOpen(id) ? this.campaign : new Campaign(copyOf(this.store), this.campaign.ids);
  }
  end(): void { this.id = null; this.last = null; this.early = null; this.book = this.campaign; }

  /** The room has changed: a battle begins, or one is over and its result has come. */
  look(room: Room | null): void {
    const m = room?.match;
    if (!room || !m || m.mission === undefined || m.mission !== this.id) return;
    if (room.phase === 'battle') {
      const b = room.battle, plan = b?.plans[0];
      if (!b || !plan || b.id === this.battle) return;
      this.battle = b.id;
      this.early = null;
      this.build = plan.build;
      // (The last change before the battle may not have been written down yet, and the page may never see the end of it.)
      this.draft(plan.build);
      return;
    }
    if (!m.last || m.round === this.seen) return;
    this.seen = m.round;
    this.record(m.last, m.round);
  }

  /** The try is given up in the middle. (What was won by then is won, and what had hardly begun was no try.) */
  gaveUp(result: MissionResult): void {
    if (this.id !== null && (result.won || result.ticks >= HARDLY)) this.record(result, -1);
  }

  /** The page may never come back, and the try that runs is won: that is written down now. The rest comes at its end, without counting it twice. */
  mayGo(result: MissionResult): void {
    if (this.id === null || !result.won || this.early) return;
    const before = openTitles(this.book.sections());
    this.early = { recorded: this.book.record(this.id, result, this.toKeep(this.build)), before };
  }

  /** What the player has built, also without a try. */
  draft(build: readonly BuildOp[]): void {
    const own = this.toKeep(build);
    if (this.id === null || !own) return;
    this.patched = null;
    this.book.saveDraft(this.id, own);
  }
  /** The mission has changed since its build was kept, and this is what can still be built of it. */
  patch(build: readonly BuildOp[]): void { this.patched = JSON.stringify(build); }
  /** Null for what the player has not made so: then the kept build stays. */
  private toKeep(build: readonly BuildOp[] | null): readonly BuildOp[] | null { return build && JSON.stringify(build) !== this.patched ? build : null; }

  private record(result: MissionResult, round: number): void {
    const id = this.id!, early = this.early, before = early?.before ?? openTitles(this.book.sections());
    this.early = null;
    const now = this.book.record(id, result, this.toKeep(this.build), early !== null), was = early?.recorded;
    const recorded: Recorded = was ? { progress: now.progress, fresh: now.fresh.map((on, i) => on || was.fresh[i]!) as Recorded['fresh'], first: was.first, faster: was.faster, cheaper: was.cheaper } : now;
    this.last = { id, round, result, recorded, cogs: this.book.mission(id).cogs, opened: openTitles(this.book.sections()).filter(t => !before.includes(t)) };
    this.onTried?.(this.last, this.book === this.campaign);
  }
}

/** The same content, in this page's memory only. */
function copyOf(store: KeyStore): KeyStore {
  const own = memoryStore(), touched = new Set<string>();
  return {
    get: (k): string | null => (touched.has(k) ? own.get(k) : store.get(k)),
    set: (k, v): boolean => { touched.add(k); return own.set(k, v); },
    remove: (k): void => { touched.add(k); own.remove(k); },
  };
}
