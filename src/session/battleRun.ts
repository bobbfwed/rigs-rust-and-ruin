// Runs the room's battle in this browser: follows the client session, steps the rules in time with the
// host's clock, and reports the result. A browser that joined late, or was in the background, is behind
// that clock and catches up as fast as it can without freezing the page.
//
// Players also act live (liveHost.ts). The picture runs `BattleInfo.lag` ticks behind the host's clock, and
// never beyond the tick up to which the host has promised that every act is known here; if the host falls silent
// for SILENCE_MS (a locked phone, or gone), the battle goes on by the clock with the acts there are.

import type { LiveInput, Plan } from '../sim/types';
import { TICK_RATE } from '../sim/types';
import { AheadRun } from './aheadRun';
import type { ClientSession } from './clientSession';
import { stillIn } from './room';
import type { BattleInfo, Room } from './room';
import type { GameRules } from './rules';
import { MAX_BATTLE_TICKS, giveDue } from './rules';
import type { Scheduler } from './scheduler';
import { realScheduler } from './scheduler';

/** Time between two steps. */
const FRAME_MS = 16;
/** Working time per step, so a page that catches up still answers its player. */
const BUDGET_MS = 12;
/** A page in the background gets few steps (browsers slow its timers down), so each may take longer. */
const SLOW_GAP_MS = 250;
const SLOW_BUDGET_MS = 250;
/** Without a word from the host for this long (while this page itself was running), the battle goes on without it. */
export const SILENCE_MS = 2000;
/** A battle that another host carries on may seem this many ticks behind the old one before it counts as starting anew. */
const SAME_CLOCK = 30;

/** The host session, when it is on this page: it has the acts first, and the bots look at this page's battle. */
export interface LiveDesk {
  /** The acts of the battle so far; null when it is not the one the session runs. */
  liveOf(battle: string): readonly LiveInput[] | null;
  /** Nobody steers: this page may run ahead of the clock. */
  readonly liveFree: boolean;
  /** After each tick. */
  ranTo(battle: unknown, ticks: number): void;
  /** After each step of several ticks. */
  flushLive(): void;
}

export interface RunnerOptions {
  scheduler?: Scheduler;
  /** Time between two steps (default FRAME_MS). */
  frameMs?: number;
  /** The host session while this page hosts, else null. */
  desk?: () => LiveDesk | null;
  /** Measures the working time of a step; injectable for tests. */
  workClock?: () => number;
  /** False: the own rig waits for the host like everything else (for comparing the two). */
  ahead?: boolean;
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
  /** The own rig ahead of the battle (aheadRun.ts); null if the rules cannot do that. */
  readonly ahead: AheadRun<B> | null;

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
  /** Place in the list of live acts of the next one to hand over. */
  private next = 0;
  /** The list these places are in, and the join (ClientSession.joins) after which the battle was last begun again. */
  private acts: readonly LiveInput[] = [];
  private againAfter: number | null = null;
  /** The host's messages heard so far, and this page's running time since the last. */
  private heard = 0;
  private silence = 0;
  private readonly sched: Scheduler;
  private readonly frameMs: number;
  private readonly work: () => number;
  private readonly desk: () => LiveDesk | null;
  private readonly listeners = new Set<() => void>();
  private readonly unsubscribe: () => void;

  constructor(private readonly client: ClientSession, private readonly rules: GameRules<B>, opts: RunnerOptions = {}) {
    this.sched = opts.scheduler ?? realScheduler;
    this.frameMs = opts.frameMs ?? FRAME_MS;
    this.work = opts.workClock ?? ((): number => performance.now());
    this.desk = opts.desk ?? ((): null => null);
    this.ahead = rules.ahead && opts.ahead !== false ? new AheadRun(client, rules, () => this.sched.now(), this.work) : null;
    if (this.ahead) {
      const { ahead } = this;
      client.tickNow = (): number | null => this.tickNow(ahead);
      client.onEarly = (ticks): void => ahead.heard(ticks);
    }
    this.unsubscribe = client.subscribe(() => this.follow());
    this.follow();
  }

  /** Told when a battle starts, is over, or is dropped here (not at every step). */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  get running(): boolean { return this.battle !== null; }
  /** The player pressed Skip; while others still act, the end comes only when they are done. */
  get hurrying(): boolean { return this.battle !== null && this.skipping; }

  /** The player does not want to watch: run to the end as fast as this browser can, or as far as the others have come. */
  skip(): void {
    if (!this.battle || this.id === null || this.skipping) return;
    this.skipping = true;
    this.client.giveUpActing(this.id);
    this.plan(0);
  }

  /** Watching faster than it happens (1: as it happens). It stays so for the battles that follow, but never for somebody whose own rig is in play. */
  get rate(): number { return this.pace; }
  setRate(rate: number): void {
    this.pace = this.playing() ? 1 : rate;
    const info = this.client.room?.battle;
    // Back at normal speed near the live moment: the usual distance to it again, which swallows an uneven link.
    if (this.pace === 1 && this.battle && info && Math.abs(this.clock(info) - info.lag - this.ticks) < SAME_CLOCK) this.from = { at: info.at, ticks: -info.lag };
    else this.goOn(this.ticks);
  }
  private playing(battle = this.id): boolean {
    const { room, seat } = this.client;
    return !!room && seat !== null && stillIn(room, seat) && this.gaveUp !== battle;
  }
  /** The battle in which this player gave up acting to see the rest of it faster. */
  private gaveUp: string | null = null;
  /** While a solo match stands still (Room.paused): how far this page was between two ticks when it stopped. Null while it runs. */
  private still: number | null = null;
  /** The own rig is still in play, but the player only watches from now on: the rest of this battle at this speed. */
  hasten(rate: number): void {
    if (!this.battle || this.id === null) return;
    this.gaveUp = this.id;
    this.client.giveUpActing(this.id);
    this.setRate(rate);
  }
  /** From now on, by the host's clock as it is now, the battle goes on from this tick. */
  private goOn(ticks: number): void { if (this.battle) this.from = { at: this.client.hostNow(), ticks }; }

  /** The tick at which the picture should be by now. */
  private due(): number { return this.from.ticks + ((this.client.hostNow() - this.from.at) * TICK_RATE * this.pace) / 1000; }

  /** Whether the battle can be watched faster now: nobody steers any more. */
  get mayHurry(): boolean {
    return this.ownDesk()?.liveFree ?? this.client.liveHeard.upTo >= MAX_BATTLE_TICKS;
  }

  /** The tick of the host's clock, whatever the speed of the picture. */
  private clock(info: BattleInfo): number { return Math.floor(((this.client.hostNow() - info.at) * TICK_RATE) / 1000); }

  /** The host session, if it runs this battle on this page. */
  private ownDesk(): LiveDesk | null {
    const own = this.desk();
    return this.id !== null && own?.liveOf(this.id) ? own : null;
  }

  /** The number of ticks that may have run by now: beyond it, acts could still be missing. */
  private known(info: BattleInfo): number {
    const desk = this.ownDesk();
    if (desk) return desk.liveFree ? MAX_BATTLE_TICKS : this.clock(info);
    const promised = this.client.liveHeard.upTo + 1;
    return this.silence < SILENCE_MS ? promised : Math.max(promised, this.clock(info) - info.lag);
  }

  /**
   * How many ticks the battle here is behind where it should be (part of a tick included). Ticks that may not
   * run yet do not count: waiting for a promise is not being behind, and the last tick then stands complete.
   */
  get behind(): number {
    if (this.still !== null) return this.still;
    const info = this.client.room?.battle;
    return this.battle && info ? Math.max(0, Math.min(this.due(), this.known(info) + 1) - this.ticks) : 0;
  }

  /**
   * The tick at which an act made now counts for the own rig that is ahead; null: nothing is ahead. In a planned battle nothing is until the
   * player does something: by hand that is only the Core, and until then everybody is seen at the same moment.
   */
  private tickNow(ahead: AheadRun<B>): number | null {
    const info = this.client.room?.battle;
    if (!info || !this.mayAhead(info) || (!ahead.mine && !this.goAhead())) return null;
    return ahead.at;
  }
  private goAhead(): boolean {
    const info = this.client.room?.battle, { seat } = this.client;
    if (!this.ahead || !this.battle || !info || seat === null || !this.mayAhead(info)) return false;
    return this.ahead.begin(this.battle, seat, this.ticks, this.due(), info.lag, this.actsOf(info), this.next);
  }
  /** Only for somebody who steers, at normal speed, in step with the others, and when there is anything to wait for. */
  private mayAhead(info: BattleInfo): boolean {
    return info.lag > 1 && this.pace === 1 && this.still === null && !this.skipping && this.playing() && !this.botPlays() && this.client.status === 'joined' && !this.client.hostHidden
      && this.wanted - this.ticks < SAME_CLOCK && this.due() > -info.lag - TICK_RATE;
  }
  private botPlays(): boolean { const { room, seat } = this.client; return seat !== null && room?.seats[seat]?.autopilot === true; }
  private actsOf(info: BattleInfo): readonly LiveInput[] { return this.desk()?.liveOf(info.id) ?? info.live; }
  /** After the battle has run on: the own rig as well. */
  private runAhead(info: BattleInfo): void {
    const { ahead } = this;
    if (!ahead || !this.battle) return;
    if (!this.mayAhead(info)) { ahead.end(); return; }
    if (!ahead.mine && !(this.client.room?.match?.live && this.goAhead())) return;
    ahead.advance(this.battle, this.ticks, this.due(), this.actsOf(info), this.next, this.ownDesk() ? -1 : this.client.liveHeard.upTo);
  }

  /** The picture is about to be drawn: step now, instead of when the timer fires. */
  pump(): void {
    if (!this.battle || this.still !== null) return;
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
    if (this.pace !== 1 && this.playing(info.id)) this.setRate(1);
    if (info.id === this.id) {
      if (this.battle) this.stand(info, room.paused === true);
      // Another player has taken over as host in the middle of the battle: it goes on where it is, by the new clock.
      // (Whoever was behind the old one still catches up.)
      if (info.at !== this.at) {
        this.at = info.at;
        if (this.pace === 1 && this.clock(info) - info.lag >= this.wanted - SAME_CLOCK) this.from = { at: info.at, ticks: -info.lag };
        else this.goOn(Math.max(this.ticks, Math.min(MAX_BATTLE_TICKS, this.wanted)));
      }
      return;
    }
    this.stop();
    this.id = info.id;
    if (this.client.lastResult?.battle === info.id) return; // already run (this runner is new)
    if (!this.begin(room, info)) return;
    this.acts = info.live;
    this.againAfter = null;
    this.at = info.at;
    this.wanted = 0;
    this.heard = this.client.liveHeard.count;
    this.silence = 0;
    this.from = { at: info.at, ticks: -info.lag };
    this.lastStep = this.sched.now();
    this.plan(0);
    this.stand(info, room.paused === true);
    this.emit();
  }

  /**
   * A solo match stands still, or goes on: from the very tick, as if no time had passed. The host has moved the
   * start of the battle by the length of the pause, so nothing is behind and nothing has to be caught up with.
   */
  private stand(info: BattleInfo, on: boolean): void {
    if (on === (this.still !== null)) return;
    if (on) {
      this.still = Math.min(1, this.behind);
      this.sched.clearTimeout(this.timer);
      this.timer = null;
      return;
    }
    const part = this.still!;
    this.still = null;
    this.at = info.at;
    this.wanted = this.ticks;
    this.silence = 0;
    this.lastStep = this.sched.now();
    if (this.pace === 1) this.from = { at: info.at, ticks: -info.lag };
    else this.goOn(this.ticks + part);
    this.plan(0);
  }

  /** The battle from its first tick. False when this browser cannot run it. */
  private begin(room: Room, info: BattleInfo): boolean {
    this.ahead?.end();
    try {
      const battle = this.rules.startCombat(room.match!, this.plansOf(room, info));
      if (this.battle) this.last = this.battle;
      this.battle = battle;
    } catch (e) { this.fail(info.id, e); return false; }
    this.ticks = 0;
    this.next = 0;
    return true;
  }

  /**
   * Whether this page has run the battle with other acts than the host's list has: some came for ticks that
   * have passed (the link was gone for longer than this page waits), or a new host knows others. Asked for
   * once after every join: on a link that is always late, the comparison at the end has to do.
   */
  private wentWrong(acts: readonly LiveInput[]): boolean {
    // Between two hosts the list on hand may be an old one; the next welcome brings the right one.
    if (this.client.status !== 'joined' && !this.ownDesk()) return false;
    const old = this.acts;
    this.acts = acts;
    const late = this.next < acts.length && acts[this.next]!.tick < this.ticks;
    const other = old !== acts && (acts.length < this.next || old.slice(0, this.next).some((a, i) => JSON.stringify(a) !== JSON.stringify(acts[i])));
    if (!late && !other) return false;
    this.next = Math.min(this.next, acts.length);
    if (this.againAfter === this.client.joins) return false;
    this.againAfter = this.client.joins;
    return true;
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
    const id = this.id;
    const room = this.client.room, info = room?.battle;
    if (this.disposed || !this.battle || id === null || !info || this.still !== null) return;
    const now = this.sched.now();
    const budget = now - this.lastStep > SLOW_GAP_MS ? SLOW_BUDGET_MS : BUDGET_MS;
    this.silence += Math.min(SLOW_GAP_MS, Math.max(0, now - this.lastStep));
    this.lastStep = now;
    if (this.client.liveHeard.count !== this.heard) { this.heard = this.client.liveHeard.count; this.silence = 0; }
    const known = this.known(info);
    this.wanted = Math.max(0, Math.floor(this.due()));
    // Faster than it happens, up to the live moment: from there on as it happens.
    if (this.pace !== 1 && this.wanted > known) { this.wanted = Math.max(known, this.ticks); this.goOn(this.wanted); }
    const desk = this.ownDesk();
    const acts = desk?.liveOf(id) ?? info.live;
    if (this.wentWrong(acts)) {
      // From the start again, and quickly to where the others are, like somebody who joins late.
      if (!this.begin(room, info)) return;
      this.emit();
    }
    const battle = this.battle;
    const target = Math.min(this.skipping ? MAX_BATTLE_TICKS : this.wanted, known);
    const until = this.work() + budget;
    try {
      while (this.ticks < target && this.ticks < MAX_BATTLE_TICKS && !this.rules.combatDone(battle)) {
        this.next = giveDue(this.rules, battle, acts, this.next, this.ticks);
        this.rules.stepCombat(battle);
        this.ticks++;
        this.ahead?.ran(battle, this.ticks);
        desk?.ranTo(battle, this.ticks);
        this.onTick?.();
        if (this.work() >= until) break;
      }
      desk?.flushLive();
      if (!this.rules.combatDone(battle) && this.ticks < MAX_BATTLE_TICKS) { this.runAhead(info); this.plan(this.frameMs); return; }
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
    this.ahead?.end();
    if (this.battle) this.last = this.battle;
    this.battle = null;
    this.skipping = false;
    this.still = null;
  }

  private emit(): void {
    for (const fn of [...this.listeners]) fn();
  }
}
