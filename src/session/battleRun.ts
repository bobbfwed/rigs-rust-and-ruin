// Runs the room's battle in this browser: follows the client session, steps the rules in time with the
// host's clock, and reports the result. A browser that joined late, or was in the background, is behind
// that clock and catches up as fast as it can without freezing the page.

import type { Plan } from '../sim/types';
import { TICK_RATE } from '../sim/types';
import type { ClientSession } from './clientSession';
import { stillIn } from './room';
import type { BattleInfo, Room } from './room';
import type { GameRules } from './rules';
import { MAX_BATTLE_TICKS } from './rules';
import type { Scheduler } from './scheduler';
import { realScheduler } from './scheduler';

/** Time between two steps. */
const FRAME_MS = 16;
/** Working time per step, so a page that catches up still answers its player. */
const BUDGET_MS = 12;
/** A page in the background gets few steps (browsers slow its timers down), so each may take longer. */
const SLOW_GAP_MS = 250;
const SLOW_BUDGET_MS = 250;

export interface RunnerOptions {
  scheduler?: Scheduler;
  /** Time between two steps (default FRAME_MS). */
  frameMs?: number;
  /** Measures the working time of a step; injectable for tests. */
  workClock?: () => number;
}

export class BattleRunner<B = unknown> {
  /** The running battle, for the picture; null outside a battle and once it is over here. */
  battle: B | null = null;
  /** Id of the battle this runner has started (or finished) last. */
  id: string | null = null;
  ticks = 0;
  /** The battle that ended here last, for the last picture and the summary. */
  last: B | null = null;
  /** Told after every single tick, also while catching up: what happened in it is only there until the next. */
  onTick: (() => void) | null = null;

  private timer: unknown = null;
  private lastStep = 0;
  private skipping = false;
  /** Times the speed of the battle, and the moment (host's clock, ticks run by then) from which that counts. */
  private pace = 1;
  private from = { at: 0, ticks: 0 };
  /** The start of the battle as the host gives it (another host has another clock), and the tick that was due at the last step. */
  private at = 0;
  private wanted = 0;
  private disposed = false;
  private readonly sched: Scheduler;
  private readonly frameMs: number;
  private readonly work: () => number;
  private readonly listeners = new Set<() => void>();
  private readonly unsubscribe: () => void;

  constructor(private readonly client: ClientSession, private readonly rules: GameRules<B>, opts: RunnerOptions = {}) {
    this.sched = opts.scheduler ?? realScheduler;
    this.frameMs = opts.frameMs ?? FRAME_MS;
    this.work = opts.workClock ?? ((): number => performance.now());
    this.unsubscribe = client.subscribe(() => this.follow());
    this.follow();
  }

  /** Told when a battle starts, is over, or is dropped here (not at every step). */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  get running(): boolean { return this.battle !== null; }

  /** The player does not want to watch: run to the end as fast as this browser can. */
  skip(): void {
    if (!this.battle || this.skipping) return;
    this.skipping = true;
    this.plan(0);
  }

  /** Watching faster than it happens (1: as it happens). It stays so for the battles that follow, but never for somebody whose own rig is in play. */
  get rate(): number { return this.pace; }
  setRate(rate: number): void {
    this.pace = this.playing() ? 1 : rate;
    this.goOn(this.ticks);
  }
  private playing(): boolean {
    const { room, seat } = this.client;
    return !!room && seat !== null && stillIn(room, seat);
  }
  /** From now on, by the host's clock as it is now, the battle goes on from this tick. */
  private goOn(ticks: number): void { if (this.battle) this.from = { at: this.client.hostNow(), ticks }; }

  /** The tick at which the picture should be by now. */
  private due(): number { return this.from.ticks + ((this.client.hostNow() - this.from.at) * TICK_RATE * this.pace) / 1000; }

  /** How many ticks the battle here is behind the host's clock (part of a tick included). */
  get behind(): number {
    const info = this.client.room?.battle;
    return this.battle && info ? Math.max(0, this.due() - this.ticks) : 0;
  }

  /** The picture is about to be drawn: step now, instead of when the timer fires. */
  pump(): void {
    if (!this.battle) return;
    this.sched.clearTimeout(this.timer);
    this.step();
  }

  dispose(): void {
    this.disposed = true;
    this.unsubscribe();
    this.stop();
    this.listeners.clear();
  }

  private follow(): void {
    if (this.disposed) return;
    const room = this.client.room;
    const info = room?.phase === 'battle' ? room.battle : null;
    if (!room || !info) { if (this.battle) { this.stop(); this.emit(); } return; }
    if (this.pace !== 1 && this.playing()) this.setRate(1);
    if (info.id === this.id) {
      // Another player has taken over as host in the middle of the battle: it goes on where it is, by the new clock.
      // (Whoever was behind the old one still catches up.)
      if (info.at !== this.at) { this.at = info.at; this.goOn(Math.max(this.ticks, Math.min(MAX_BATTLE_TICKS, this.wanted))); }
      return;
    }
    this.stop();
    this.id = info.id;
    if (this.client.lastResult?.battle === info.id) return; // already run (this runner is new)
    try {
      this.battle = this.rules.startCombat(room.match!, this.plansOf(room, info));
    } catch (e) { this.fail(info.id, e); return; }
    this.ticks = 0;
    this.at = info.at;
    this.wanted = 0;
    this.from = { at: info.at, ticks: 0 };
    this.lastStep = this.sched.now();
    this.plan(0);
    this.emit();
  }

  /** The plans came from another browser: each is checked again, and one the rules refuse counts as none. */
  private plansOf(room: Room, info: BattleInfo): (Plan | null)[] {
    return info.plans.map((plan, seat) => {
      if (!plan) return null;
      const checked = this.rules.checkPlan(room.match!, seat, plan);
      return checked.ok ? checked.value : null;
    });
  }

  private plan(ms: number): void {
    this.sched.clearTimeout(this.timer);
    this.timer = this.sched.setTimeout(() => this.step(), ms);
  }

  private step(): void {
    this.timer = null;
    const battle = this.battle;
    const id = this.id;
    const info = this.client.room?.battle;
    if (this.disposed || !battle || id === null || !info) return;
    const now = this.sched.now();
    const budget = now - this.lastStep > SLOW_GAP_MS ? SLOW_BUDGET_MS : BUDGET_MS;
    this.lastStep = now;
    this.wanted = Math.max(0, Math.floor(this.due()));
    const target = this.skipping ? MAX_BATTLE_TICKS : this.wanted;
    const until = this.work() + budget;
    try {
      while (this.ticks < target && this.ticks < MAX_BATTLE_TICKS && !this.rules.combatDone(battle)) {
        this.rules.stepCombat(battle);
        this.ticks++;
        this.onTick?.();
        if (this.work() >= until) break;
      }
      if (!this.rules.combatDone(battle) && this.ticks < MAX_BATTLE_TICKS) { this.plan(this.frameMs); return; }
      const after = this.rules.finishCombat(battle);
      this.stop();
      this.client.reportResult(id, after, this.ticks);
    } catch (e) { this.fail(id, e); return; }
    this.emit();
  }

  /** This browser cannot run the battle: it takes the host's result. */
  private fail(id: string, e: unknown): void {
    // eslint-disable-next-line no-console
    console.error('BattleRunner: the battle failed', e);
    this.stop();
    this.client.skipBattle(id);
    this.emit();
  }

  private stop(): void {
    this.sched.clearTimeout(this.timer);
    this.timer = null;
    if (this.battle) this.last = this.battle;
    this.battle = null;
    this.skipping = false;
  }

  private emit(): void {
    for (const fn of [...this.listeners]) fn();
  }
}
