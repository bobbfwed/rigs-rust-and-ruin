// The bots' plans, made in the background while people plan theirs: one bot after the other, a few
// milliseconds at a time, so the host's page never stands still. A plan follows from the state, the seat and
// the level alone, so it does not matter when it is made. The plans stay in here until the reveal: they are
// never part of the room.

import type { MatchState, Plan } from '../sim/types';
import type { BotLevel } from './botLevels';
import type { GameRules } from './rules';
import type { Scheduler } from './scheduler';

/** Working time in one go while people plan, and once only the bots are missing. */
const SLICE_MS = 8;
const HURRY_SLICE_MS = 40;
/** Pause after each go, and between two bots. */
const HURRY_PAUSE_MS = 1;
const PAUSE_MS = 16;
const BOT_PAUSE_MS = 100;
/** A page in the background gets few turns, each of them late, so it may take longer over them. */
const LATE_MS = 500;
const SLOW_SLICE_MS = 120;

export interface BotSeat { seat: number; level: BotLevel }

export class BotPlanner {
  private match: MatchState | null = null;
  private wanted: readonly BotSeat[] = [];
  private hurry = false;
  private readonly plans = new Map<number, { level: BotLevel; plan: Plan | null }>();
  private job: (BotSeat & { steps: Generator<void, Plan> }) | null = null;
  private timer: unknown = null;
  /** When the next go is due, by the work clock. */
  private due = 0;

  /** `onReady`: every plan is there, and the battle was waiting for them. */
  constructor(
    private readonly rules: GameRules, private readonly clock: Scheduler, private readonly work: () => number,
    private readonly complain: (what: string, e?: unknown) => void, private readonly onReady: () => void,
  ) {}

  /** The seats bots plan for in this state (null: none now). `hurry`: the battle waits for them. */
  follow(match: MatchState | null, wanted: readonly BotSeat[], hurry: boolean): void {
    this.take(match, wanted);
    this.hurry = hurry;
    // Rules that cannot work in steps are asked when the plans are needed.
    if (!match || !this.rules.planSteps || !this.next()) { this.clock.clearTimeout(this.timer); this.timer = null; return; }
    if (this.timer === null) this.arm(hurry ? HURRY_PAUSE_MS : PAUSE_MS);
  }

  /** Works on the missing plans for at most `ms`. True once there are all of them. */
  finish(match: MatchState, wanted: readonly BotSeat[], ms: number): boolean {
    this.take(match, wanted);
    const until = this.work() + (this.rules.planSteps ? ms : Infinity);
    while (this.next()) {
      if (this.work() >= until) return false;
      this.step();
    }
    return true;
  }

  /** The finished plan of a seat; null also if the bot failed. */
  planOf(seat: number): Plan | null { return this.plans.get(seat)?.plan ?? null; }

  stop(): void { this.follow(null, [], false); }

  private take(match: MatchState | null, wanted: readonly BotSeat[]): void {
    if (match !== this.match) { this.plans.clear(); this.job = null; }
    this.match = match;
    this.wanted = wanted;
  }

  /** The next plan to make, or null. */
  private next(): BotSeat | null {
    return this.wanted.find(w => this.plans.get(w.seat)?.level !== w.level) ?? null;
  }

  /** One step of the running bot, or the start of the next one. True when a plan was finished. */
  private step(): boolean {
    const match = this.match!;
    const { seat, level } = this.next()!;
    let plan: Plan | null = null;
    try {
      let made: Plan;
      if (this.rules.planSteps) {
        if (this.job?.seat !== seat || this.job.level !== level) this.job = { seat, level, steps: this.rules.planSteps(match, seat, level) };
        const s = this.job.steps.next();
        if (!s.done) return false;
        made = s.value;
      } else made = this.rules.botPlan(match, seat, level);
      const checked = this.rules.checkPlan(match, seat, made);
      if (checked.ok) plan = checked.value;
      else this.complain(`a bot's plan was refused (${checked.code})`);
    } catch (e) { this.complain('a bot failed to plan', e); }
    this.job = null;
    this.plans.set(seat, { level, plan });
    return true;
  }

  private arm(ms: number): void {
    this.due = this.work() + ms;
    this.timer = this.clock.setTimeout(() => { this.timer = null; this.slice(); }, ms);
  }

  private slice(): void {
    if (!this.match || !this.next()) return;
    const began = this.work();
    const until = began + (began - this.due > LATE_MS ? SLOW_SLICE_MS : this.hurry ? HURRY_SLICE_MS : SLICE_MS);
    let finished = false;
    while (this.next() && !(finished && !this.hurry)) {
      finished = this.step();
      if (this.work() >= until) break;
    }
    if (this.next()) this.arm(this.hurry ? HURRY_PAUSE_MS : finished ? BOT_PAUSE_MS : PAUSE_MS);
    else if (this.hurry) this.onReady();
  }
}
