// The solo match on this device, kept so that it outlives the page: phones throw hidden tabs away, and a reload
// would end the match. One slot: the room as it is at the start of a planning phase, and the player's plan of that
// round. A battle cut short by the reload begins again from its planning phase. Only the very same build goes on with
// it (as in an online room): with other rules the same plans would give another battle.

import { acceptRoom } from '../session/acceptRoom';
import { isMapId, mapName } from '../session/maps';
import type { Room } from '../session/room';
import { inMatch, onlyHostPlays } from '../session/room';
import type { GameRules } from '../session/rules';
import type { KeyStore } from '../session/store';
import { sameBuild } from '../session/versionText';
import type { Plan } from '../sim/types';

export const SOLO_KEY = 'rrr.solo';
/** Goes up when the format changes; older ones are dropped. */
const FORMAT = 1;

export interface SoloMatch { room: Room; seat: number; plan: Plan | null }
/** What the menu says about it. */
export interface SoloSummary { round: number; map: string; bots: number }

export class SoloSave {
  private match: SoloMatch | null;
  /** The match on this page is the one that is kept: its round, and the plan written with it. */
  private round: string | null = null;
  private wrote: Plan | null = null;

  constructor(private readonly store: KeyStore, private readonly rules: GameRules, private readonly app: string) {
    this.match = this.read();
  }

  /** The match that can be continued, or null. */
  get kept(): SoloMatch | null { return this.match; }
  get summary(): SoloSummary | null {
    const r = this.match?.room;
    return r?.match ? { round: r.match.round, map: mapName(r.match.map), bots: r.seats.filter(s => s.kind === 'bot').length } : null;
  }

  /**
   * The solo match on this page changed. Every planning phase is written once as it begins; the plan follows when the
   * battle begins, and when the page is `leaving` the screen (perhaps for good).
   */
  follow(room: Room | null, seat: number | null, plan: Plan | null, leaving: boolean): void {
    // (Missions of the campaign keep their own builds, and leave the match that is kept here alone.)
    if (!room?.match || room.match.mission !== undefined || seat === null) return;
    if (room.phase === 'finished') { this.end(); return; }
    if (!inMatch(room)) return;
    const round = `${room.match.seed}:${room.match.round}`;
    if (round !== this.round) {
      if (room.phase !== 'planning') return;
      this.round = round;
      this.match = { room, seat, plan };
    } else if (!this.match || !plan || plan === this.wrote || (room.phase === 'planning' && !leaving)) return;
    else this.match = { ...this.match, plan };
    this.wrote = plan;
    this.write();
  }

  /** The match on this page is over, or its player left it. (One that is kept from before stays.) */
  end(): void { if (this.round !== null) this.drop(); }

  /** Throw away what is kept. */
  drop(): void {
    this.match = null;
    this.round = null;
    this.wrote = null;
    this.store.remove(SOLO_KEY);
  }

  private write(): void {
    // (First gone, then written: where the new one finds no room, no old round is offered in its place.)
    this.store.remove(SOLO_KEY);
    try { this.store.set(SOLO_KEY, JSON.stringify({ v: FORMAT, app: this.app, ...this.match })); } catch { /* not kept: the match goes on */ }
  }

  private read(): SoloMatch | null {
    const text = this.store.get(SOLO_KEY);
    if (text === null) return null;
    try {
      const x = JSON.parse(text) as { v?: unknown; app?: unknown; room?: unknown; seat?: unknown; plan?: unknown } | null;
      if (x?.v === FORMAT && typeof x.app === 'string' && sameBuild(x.app, this.app)) {
        const room = acceptRoom(x.room);
        if (room?.match && room.phase === 'planning' && !room.match.over && isMapId(room.match.map) && x.seat === room.hostSeat && onlyHostPlays(room)) {
          const plan = x.plan ? this.rules.checkPlan(room.match, room.hostSeat, x.plan as Plan) : null;
          return { room, seat: room.hostSeat, plan: plan?.ok ? plan.value : null };
        }
      }
    } catch { /* broken: dropped like one of another build */ }
    this.store.remove(SOLO_KEY);
    return null;
  }
}
