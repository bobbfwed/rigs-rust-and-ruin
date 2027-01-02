// Makes a report of a problem from what the player writes and from what is being played, and sends it (src/stats/reports.ts). No DOM.

import type { KeyStore } from '../session/store';
import type { Scheduler } from '../session/scheduler';
import type { DeviceFacts } from '../stats/device';
import type { Parcel, Report, ReportKind, Scene } from '../stats/reports';
import { RIG_MOST, parcelOf, reportBox, wordsOf } from '../stats/reports';
import type { Answer, Outbox } from '../stats/slots';
import type { AppController } from './controller';

export interface ReportDeps {
  device(): DeviceFacts;
  /** The last mistakes of the program. */
  errors(): readonly string[];
  send(parcel: Parcel): Promise<Answer>;
}

/** What is being played, without anybody's name, and without the room code. */
export function sceneOf(ctrl: AppController): Scene {
  const { room, mission } = ctrl, m = room?.match ?? null, solo = ctrl.state.solo, seat = ctrl.mySeat;
  const plan = seat === null ? null : room?.phase === 'battle' ? room.battle?.plans[seat] ?? null : ctrl.draft;
  // (In a mission only what was built counts: what is done in its battle is not planned.)
  const rig = plan ? JSON.stringify(mission !== null ? plan.build : plan) : '';
  return {
    screen: ctrl.screen, game: !room ? '' : mission !== null ? 'mission' : solo ? 'solo' : room.public ? 'open' : 'code',
    phase: room?.phase ?? '', round: m?.round ?? 0, players: room?.seats.filter(s => s.kind !== 'open').length ?? 0, bots: room?.seats.filter(s => s.kind === 'bot').length ?? 0,
    host: ctrl.isHost, live: m?.live === true, teams: !!m?.teams, mission: mission ?? '', map: m?.map ?? '', gravity: room?.settings.gravity ?? '', seed: m?.seed ?? 0, rig: rig.length <= RIG_MOST ? rig : '',
    link: ctrl.banner?.kind ?? '', fail: ctrl.lastFailure ?? '',
  };
}

export class ReportDesk {
  private readonly box: Outbox<Parcel>;
  constructor(private readonly deps: ReportDeps, store: KeyStore, private readonly sched: Scheduler, private readonly app: string) {
    this.box = reportBox(store, sched, p => deps.send(p));
    this.box.plan();
  }
  /** The report as it stands now: the scene is that in which the form was opened. */
  make(scene: Scene, kind: ReportKind, text: string, speed: { ms: number; slow: number } | null): Report {
    return { kind, text: wordsOf(text), app: this.app, at: `${new Date(this.sched.now()).toISOString().slice(0, 16)}Z`, device: this.deps.device(), ms: speed?.ms ?? 0, slow: speed?.slow ?? 0, errors: [...this.deps.errors()], ...scene };
  }
  /** False: it could not go out now. It is kept, and goes later. */
  send(report: Report, picture: string | null): Promise<boolean> { return this.box.put(parcelOf(report, picture)); }
  /** Reports that could not go out yet. */
  get waiting(): number { return this.box.waiting; }
  networkBack(): void { this.box.plan(true); }
}
