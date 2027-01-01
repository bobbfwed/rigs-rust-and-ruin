// What the page does about the statistics: it counts the battle that runs, and decides when something of it goes into the book. The rules:
// - A battle counts once, when it is over here and the room goes on, or when its player gives it up or leaves. The runner may begin the same battle
//   again after a lost connection, the page may be opened again in the middle, a second tab may watch it too: a battle is known by the match and the round.
// - A match is played once the first battle with the own rig in it is over, and won when it ends so, whoever of the team is still standing.
// - Whoever comes late counts what they were in.
// - A try at a mission counts as it does in the campaign: not if it is given up right at the start. A cog counts when it is won for the first time.
// No DOM.

import { cogCount, cogsIn } from '../campaign/progress';
import type { Room } from '../session/room';
import type { Combat } from '../sim/combat';
import type { MissionResult } from '../sim/missions/types';
import { wonBy } from '../sim/teams';
import type { MatchState } from '../sim/types';
import type { MatchCount, StatsBook } from './book';
import { BattleTally, addCount } from './count';
import type { SeatCount } from './count';
import type { Counters, Field } from './stats';

/** A battle given up sooner than this, in ticks, was none (as `HARDLY` in app/missionDesk.ts). */
const HARDLY = 120;

/** The battle that runs, as the room had it when it began. */
interface Now { id: string; before: MatchState; seat: number | null; kind: 'solo' | 'code' | 'open'; /** The cogs of this mission that the player had by then, as bits. */ cogs: number }
/** What every seat did in the last battle that is over. */
export interface RoundCount { seed: number; round: number; seats: (SeatCount | null)[] }

export class StatsDesk {
  /** The last battle, for the summary after it. */
  last: RoundCount | null = null;
  private now: Now | null = null;
  /** A battle that is given up: what the room still says of it does not count. */
  private gone = '';
  private tally: BattleTally | null = null;
  private of: unknown = null;

  /** `cogs`: those that the player has of a mission, as bits. */
  constructor(readonly book: StatsBook, private readonly cogs: (mission: string) => number = () => 0) {}

  /** After every tick of the real battle, also of those that are skipped or caught up with; never of the own rig ahead of it. */
  tick(battle: unknown): void {
    if (battle !== this.of) { this.of = battle; this.tally = new BattleTally(battle as Combat); }
    this.tally!.take();
  }

  /** The room has changed. */
  look(room: Room | null, seat: number | null, solo: boolean): void {
    const b = room?.phase === 'battle' ? room.battle : null;
    if (this.now && this.now.id !== b?.id) this.close(room?.match ?? null, seat);
    if (b && room?.match && !this.now && b.id !== this.gone) this.now = { id: b.id, before: room.match, seat, kind: solo ? 'solo' : room.public === true ? 'open' : 'code', cogs: room.match.mission === undefined ? 0 : this.cogs(room.match.mission) };
    // (The seat may come a moment after the room.)
    if (this.now && this.now.seat === null) this.now.seat = seat;
    const m = room?.phase === 'finished' ? room.match : null;
    if (m && seat !== null && m.mission === undefined && wonBy(m, seat) && this.book.has(`p${m.seed}`)) this.book.once([`w${m.seed}`], kinds(m, solo ? 'solo' : room!.public === true ? 'open' : 'code', true));
  }

  /** The player leaves, or gives up the try that runs (`result`: what it has come to). */
  stop(result?: MissionResult): void {
    const { now } = this;
    if (!now) return;
    this.gone = now.id;
    if (this.count(now) && (result?.won || this.tally!.ticks >= HARDLY)) this.close(null, now.seat, result);
    else { this.now = null; this.drop(); }
  }

  /** What everybody has done in this match so far, as far as this page knows; null: nothing is known. */
  table(m: MatchState | null | undefined): MatchCount | null { const t = this.book.match; return m && m.mission === undefined && t?.seed === m.seed ? t : null; }

  // ----------------------------------------------------------------

  /** The count that belongs to this battle. */
  private count(now: Now): BattleTally | null { const t = this.tally; return t && t.ticks > 0 && t.seed === now.before.seed && t.round === now.before.round ? t : null; }
  private drop(): void { this.tally = null; this.of = null; }

  private close(room: MatchState | null, seat: number | null, result?: MissionResult): void {
    const now = this.now!, t = this.count(now), { before } = now, me = seat ?? now.seat;
    this.now = null;
    this.drop();
    if (!t) return;
    // (The room has been opened again from a copy, and is still in this round: the battle was broken off, and will be fought from its start.)
    if (room?.seed === before.seed && before.mission === undefined && room.mission === undefined && room.round === before.round && !room.over) return;
    const seats = before.rigs.map((_, s) => t.of(s)), own = me === null ? null : seats[me] ?? null;
    this.last = { seed: before.seed, round: before.round, seats };
    const after = room?.seed === before.seed && room.mission === before.mission ? room : null;
    if (before.mission !== undefined) {
      const last = result ?? after?.last;
      if (own) this.book.once([`b${now.id}`], { ...deeds(own), tries: 1, missionWon: last?.won ? 1 : 0, cogs: last ? cogCount(cogsIn(last) & ~now.cogs) : 0, lost: own.lost });
      return;
    }
    const table = this.table(before), fresh = !table?.rounds.includes(before.round);
    if (fresh) this.book.setMatch({ seed: before.seed, rounds: [...(table?.rounds ?? []), before.round], seats: seats.map((s, i) => { const old = table?.seats[i]; return s && old ? addCount(old, s) : s ?? old ?? null; }) });
    if (!own || me === null) return;
    // (In the first rounds who falls off the map is hauled back up, so the rules have the last word.)
    const lives = after ? after.rigs[me]?.alive === true : own.lost === 0;
    const more: Counters = { ...deeds(own), rounds: 1, survived: lives ? 1 : 0, lost: lives ? 0 : 1, bestCores: this.table(before)?.seats[me]?.cores ?? own.cores };
    const first = !this.book.has(`p${before.seed}`);
    this.book.once([`r${before.seed}:${before.round}`, `p${before.seed}`], first ? { ...more, ...kinds(before, now.kind, false) } : more);
  }
}

const deeds = (s: SeatCount): Counters => ({ shots: s.shots, hits: s.hits, harm: s.harm, cores: s.cores, beams: s.beams, out: s.out, metres: s.metres, secs: s.secs, air: s.air, bestShot: s.bestShot });

/** One match more, played or won, in all the kinds that it belongs to. */
function kinds(m: MatchState, kind: Now['kind'], won: boolean): Counters {
  const name = (k: 'solo' | 'code' | 'open' | 'live' | 'team'): Field => (won ? `${k}Won` : k);
  return { [won ? 'won' : 'played']: 1, [name(kind)]: 1, ...(m.live ? { [name('live')]: 1 } : {}), ...(m.teams ? { [name('team')]: 1 } : {}) };
}
