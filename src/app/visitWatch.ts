// Looks at the game after every change and tells the record of the visit what is being played (src/stats/visit.ts). No DOM.

import type { Room } from '../session/room';
import type { VisitCounter } from '../stats';
import type { Tried } from './missionDesk';

/** What it has to know of the controller. */
export interface Watched {
  readonly room: Room | null;
  readonly mission: string | null;
  readonly mySeat: number | null;
  readonly state: { readonly solo: boolean };
  readonly campaign: { mission(id: string): { cogs: number } };
}

export class VisitWatch {
  private battle = '';
  private playing = false;
  constructor(private readonly visit: VisitCounter, private readonly game: Watched) {}

  look(): void {
    const { visit, game } = this, { room, mission } = game, m = room?.match, on = !!m && room.phase !== 'lobby';
    visit.at(!on || room.phase === 'finished' ? 'menu' : room.phase === 'battle' ? 'battle' : 'build');
    if (mission !== null) visit.mission(mission, game.campaign.mission(mission).cogs > 0);
    if (on && mission === null && game.mySeat !== null) {
      this.playing = true;
      visit.match(m.seed, game.state.solo ? 'solo' : room.public === true ? 'open' : 'code', m.round, room.phase === 'finished');
      if (room.phase === 'battle' && room.battle && room.battle.id !== this.battle) { this.battle = room.battle.id; visit.round(); }
    } else if (this.playing) { this.playing = false; visit.noMatch(); }
  }
  /** `kept`: it counts in the campaign. Else its cogs are only for show. */
  tried(t: Tried, kept: boolean): void { this.visit.tried(t.id, t.result.won, kept ? t.recorded.fresh.filter(Boolean).length : 0); }
}
