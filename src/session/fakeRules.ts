// Stand-in rules until the simulation is written: for the tests and for the page. Every rig loses a
// pseudo-random bit of its Core in each battle, a battle takes 3 seconds, the last rig standing wins.
// Deterministic: the same state and plans give the same result in every browser.

import type { LiveAct, LiveInput, MatchState, Plan, Result, Rig } from '../sim/types';
import { MAX_SEATS, TICK_RATE } from '../sim/types';
import type { GameRules } from './rules';

export const FAKE_BATTLE_TICKS = 3 * TICK_RATE;
export const FAKE_LIVE_TICKS = 10 * TICK_RATE;
const MAX_ITEMS = 400;

/** `did`: every live act and the tick at which it counted here. */
export interface FakeBattle { before: MatchState; plans: readonly (Plan | null)[]; tick: number; did: LiveInput[] }

/** Integer mixing (no floating point, so equal everywhere). */
function mix(...xs: number[]): number {
  let h = 0x811c9dc5;
  for (const x of xs) {
    h ^= x | 0;
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= h >>> 15;
  }
  return h >>> 0;
}

function hashText(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h >>> 0;
}

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const refuse = (code: string, message: string): Result<never> => ({ ok: false, code, message });

function rigFor(seat: number, seats: number): Rig {
  return {
    seat, alive: true, x: 200 + Math.round((1600 * seat) / Math.max(1, seats - 1)), y: 500, core: 1, sealed: true,
    credits: 600, beams: [], parts: [], outRound: 0, damageDealt: 0,
  };
}

const KINDS: readonly LiveAct['t'][] = ['eject', 'steer', 'jump', 'drive', 'brace', 'level', 'lean', 'hop', 'burn', 'fire', 'guard', 'surge'];

const windOf = (seed: number, round: number): number => (mix(seed, round, 77) % 41) - 20;

export const fakeRules: GameRules<FakeBattle> = {
  createMatch(setup): MatchState {
    if (setup.seats < 2 || setup.seats > MAX_SEATS) throw new Error('fakeRules: 2 to 8 seats');
    const seed = setup.seed >>> 0;
    return {
      v: 1, map: setup.map, seed, round: 1, over: false, winner: -1, wind: windOf(seed, 1),
      ...(setup.teams ? { teams: [...setup.teams] } : {}), ...(setup.live ? { live: true as const } : {}),
      rigs: Array.from({ length: setup.seats }, (_, i) => rigFor(i, setup.seats)),
      carves: [],
      ruin: { kind: 'none', left: 0, right: 2000, floor: 1000, next: { left: 0, right: 2000, floor: 1000 } },
    };
  },

  applyBuild(state, seat): Result<Rig> {
    const rig = state.rigs[seat];
    return rig ? { ok: true, value: copy(rig) } : refuse('NO_RIG', 'There is no such rig.');
  },

  checkPlan(state, seat, plan): Result<Plan> {
    const rig = state.rigs[seat];
    if (!rig?.alive) return refuse('OUT', 'This rig is out of the match.');
    const p = plan as { build?: unknown; orders?: unknown } | null;
    if (!p || !Array.isArray(p.build) || !Array.isArray(p.orders)) return refuse('BAD_PLAN', 'This plan could not be read.');
    if (p.build.length > MAX_ITEMS || p.orders.length > MAX_ITEMS) return refuse('PLAN_TOO_LONG', 'This plan has too many steps.');
    return { ok: true, value: copy({ build: p.build, orders: p.orders }) as Plan };
  },

  startCombat: (state, plans) => ({ before: copy(state), plans: copy(plans), tick: 0, did: [] }),
  stepCombat(b): void { b.tick++; },
  combatDone: b => b.tick >= fakeRules.combatTicks(b.before),
  combatTicks: state => (state.live ? FAKE_LIVE_TICKS : FAKE_BATTLE_TICKS),
  readLive: raw => (KINDS.includes((raw as { t?: unknown } | null)?.t as LiveAct['t']) ? copy(raw as LiveAct) : null),
  giveLive(b, input): void { b.did.push({ ...input, tick: Math.max(b.tick, input.tick) }); },

  finishCombat(b): MatchState {
    const s = copy(b.before);
    const did = hashText(JSON.stringify(b.did));
    for (const rig of s.rigs) {
      if (!rig.alive) continue;
      const plan = b.plans[rig.seat];
      // The plans count, so two browsers with different plans get different results.
      const loss = 5 + (mix(s.seed, s.round, rig.seat, hashText(JSON.stringify(plan ?? null)), did) % 20);
      const left = Math.max(0, Math.round(rig.core * 100) - loss);
      rig.core = left / 100;
      rig.credits += 220 + 80 * s.round;
      rig.sealed = s.round < 2;
      if (left === 0) { rig.alive = false; rig.outRound = s.round; }
    }
    const up = s.rigs.filter(r => r.alive);
    const teams = s.teams;
    if (up.length <= 1 || (teams && new Set(up.map(r => teams[r.seat])).size === 1)) {
      s.over = true;
      s.winner = up[0]?.seat ?? -1;
      if (teams) s.winnerTeam = up[0] ? teams[up[0].seat]! : -1;
    }
    s.round++;
    s.wind = windOf(s.seed, s.round);
    return s;
  },

  hashState: state => hashText(JSON.stringify(state)).toString(16).padStart(8, '0'),

  botPlan(state, seat, level): Plan {
    const power = { easy: 30, medium: 60, hard: 90 }[level];
    return { build: [], orders: [{ t: 'hop', at: mix(state.seed, state.round, seat) % 600, angle: 45, power }] };
  },
};
