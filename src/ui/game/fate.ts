// How a plan ends for the own rig, as far as its rehearsal can tell: safe, in the ruin, at a drop, or off the
// map; and what would help. The ways out are rehearsed like any plan, one after the other in the background.

import { FUEL_HOLD_TICKS, FUEL_HOP_MIN, checkPlan, fuelTank } from '../../sim/index';
import type { BuildOp, MatchState, Order, Ruin } from '../../sim/index';
import { distanceText } from './aimInfo';
import type { Threat } from './aimInfo';
import { MotionTrack } from './track';
import type { End } from './track';

export type Fate = 'safe' | 'storm' | 'breaks' | 'water' | 'drop' | 'fell';

/** Where a rig is at the end: from its left to its right side, and its lowest point. */
export interface Place { x0: number; x1: number; bottom: number }

/** `drop`: whether there is nothing close under the ground beside this place. */
export function fateOf(ruin: Ruin, p: Place, lost: End['lost'], drop: (x: number, y: number) => boolean): Fate {
  if (lost === 'fell') return 'fell';
  const n = ruin.next;
  if (p.bottom > n.floor) return 'water';
  if (p.x0 < n.left || p.x1 > n.right) return ruin.kind === 'crumble' ? 'breaks' : 'storm';
  return drop(p.x0 - 30, p.bottom) || drop(p.x1 + 30, p.bottom) ? 'drop' : 'safe';
}

/** "Moves 1570 to the left: " and then */
export const ENDS: Readonly<Record<Exclude<Fate, 'safe'>, string>> = {
  storm: 'ends in the storm', breaks: 'ends where the ground breaks off', water: 'ends in the water', drop: 'ends at the edge of a drop', fell: 'falls off the map',
};
const LEAVES: Readonly<Partial<Record<Fate, string>>> = { storm: 'leaves you in the storm', breaks: 'leaves you where the ground breaks off', water: 'leaves you in the water', fell: 'takes you off the map' };

export interface Warning { text: string; bad: boolean; dir: -1 | 0 | 1; detail: string }

/** How far a rig that started in the ruin's way has come toward safety. */
export function progress(t: Threat, start: Place, end: Place): number {
  return Math.round(t.dir === 0 ? start.bottom - end.bottom : t.dir > 0 ? end.x0 - start.x0 : start.x1 - end.x1);
}

/**
 * The one warning over the picture. `threat`: the ruin reaches the place where the rig stands. `fate`, `got`: how
 * the plan as it is ends, and how far it comes; null while that is not known. `moves`: it does move at all.
 */
export function warningOf(threat: Threat | null, fate: Fate | null, got: number, moves: boolean, detail: string): Warning | null {
  if (!threat) {
    if (fate === null || fate === 'safe' || fate === 'drop') return null;
    return { text: fate === 'fell' ? 'This plan takes you off the map' : `This plan ${ENDS[fate]}`, bad: true, dir: 0, detail: '' };
  }
  if (!moves || fate === null) return { text: threat.text, bad: true, dir: threat.dir, detail };
  if (fate === 'safe' || fate === 'drop') return { text: 'This plan gets you out in time', bad: false, dir: threat.dir, detail: '' };
  const way = threat.dir === 0 ? 'up' : threat.dir > 0 ? 'to the right' : 'to the left';
  const how = got <= 0 ? 'no nearer to safety' : `${distanceText(got)} of ${distanceText(threat.far)} ${way}`;
  return { text: `This plan ${LEAVES[fate] ?? ENDS[fate as 'storm']}: ${fate === 'fell' ? `${distanceText(threat.far)} ${way} is needed` : how}`, bad: true, dir: threat.dir, detail };
}

export interface Way { name: string; orders: Order[]; got: number; fate: Fate }

/** A few ways a player could go, the plainest first. All of them keep to the rules. */
export function waysFor(state: MatchState, seat: number, build: readonly BuildOp[], tank: number, dir: -1 | 1): { name: string; orders: Order[] }[] {
  const drive: Order = { t: 'drive', at: 0, len: 1200, dir }, angle = dir > 0 ? 55 : 125, side = dir > 0 ? 'right' : 'left';
  const hold = (at: number, spent: number): Order => ({ t: 'tilt', at, len: Math.min(1200 - at, Math.max(FUEL_HOLD_TICKS, (tank - spent) * FUEL_HOLD_TICKS)), to: 0 });
  const hop = (at: number, power: number): Order => ({ t: 'hop', at, angle, power });
  const small = Math.max(FUEL_HOP_MIN, 40), big = Math.min(100, tank);
  const all = [
    { name: `Drive ${side}`, orders: [drive] },
    { name: `Drive ${side} with Balance`, orders: [drive, hold(0, 0)] },
    { name: 'Hop first (40%), then drive with Balance', orders: [hop(30, small), drive, hold(0, small)] },
    { name: 'One full hop, then drive', orders: [hop(30, big), drive] },
    { name: 'Two half hops while driving', orders: [hop(30, Math.floor(big / 2)), hop(420, Math.floor(big / 2)), drive] },
  ];
  return all.filter(w => checkPlan(state, seat, { build: [...build], orders: w.orders }).ok);
}

/** Tries the ways out one after the other, a few milliseconds at a time. */
export class Scout {
  private todo: { name: string; orders: Order[] }[] = [];
  private now: { name: string; orders: Order[] } | null = null;
  private readonly track = new MotionTrack();
  found: Way[] = [];

  start(ways: { name: string; orders: Order[] }[]): void { this.todo = [...ways]; this.now = null; this.found = []; this.track.stop(); }
  get busy(): boolean { return this.now !== null || this.todo.length > 0; }

  /** True when another one is known. */
  work(ms: number, state: MatchState, seat: number, build: readonly BuildOp[], judge: (e: End) => { got: number; fate: Fate }): boolean {
    if (!this.now) {
      this.now = this.todo.shift() ?? null;
      if (this.now) this.track.start(state, seat, { build: [...build], orders: this.now.orders }, true);
    }
    if (!this.now || !this.track.work(ms)) return false;
    const e = this.track.end();
    if (e) this.found.push({ ...this.now, ...judge(e) });
    this.now = null;
    return true;
  }
}

/** "Drive right: 240 of 680. Hop first (40%), then drive with Balance: 610." Only what is better than the plainer ones before it. */
export function waysText(ways: readonly Way[], need: number): string {
  let best = 0;
  const parts: string[] = [];
  for (const w of ways) {
    if (w.fate === 'fell') { if (!parts.length) parts.push(`${w.name}: falls off the map`); continue; }
    if (w.got < best + 30) continue;
    best = w.got;
    parts.push(`${w.name}: ${w.fate === 'safe' || w.fate === 'drop' ? 'gets out' : parts.some(p => p.includes(' of ')) ? distanceText(w.got) : `${distanceText(w.got)} of ${distanceText(need)}`}`);
    if (w.fate === 'safe' || w.fate === 'drop') break;
  }
  return parts.length ? `${parts.slice(-2).join('. ')}.` : ways.length ? 'Nothing gets far from here: more wheels, or less weight.' : '';
}

/** Fuel for one battle, for the callers of `waysFor`. */
export const tankOf = fuelTank;
