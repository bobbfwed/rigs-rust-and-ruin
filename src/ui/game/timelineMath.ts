// The arithmetic of the timeline: lanes, steps, and where an order still fits. Times are ticks.
// Reload times and limits come from the tables of the simulation, and whether a plan holds is always
// decided by its `checkPlan`; this only looks for a place worth trying.

import { COMBAT_TICKS, HOP_RELOAD, PARTS, TICK_RATE, gearOf, partIndex } from '../../sim/index';
import { GYRO_TICKS } from '../../sim/constants';
import type { JointKey, Order, PartId, Rig } from '../../sim/index';

export const ROUND_TICKS = COMBAT_TICKS;
/** Bars snap to half seconds, with the modifier key to tenths. */
export const STEP = TICK_RATE / 2;
export const FINE = TICK_RATE / 10;

export type LaneId = 'move' | 'hop' | 'brace' | 'lean' | 'core' | `p${number}`;
export interface Lane { id: LaneId; name: string; part?: { at: JointKey; kind: PartId } }
export interface Block { from: number; to: number }

/** "Too little jump fuel now: the hop at 12.0 s and Balance at 15.0 s are gone" */
export function fuelLost(gone: readonly Order[]): string {
  const list = [...gone].sort((a, b) => a.at - b.at).map(o => `${o.t === 'hop' ? 'the hop' : o.t === 'level' ? 'Level' : 'Balance'} at ${seconds(o.at)} s`);
  const text = list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)!}`;
  return `Too little jump fuel now: ${text} ${list.length === 1 ? 'is' : 'are'} gone`;
}

export const PART_NAME: Record<PartId, string> = {
  wheel: 'Wheel', bigwheel: 'Big wheel', giantwheel: 'Giant wheel', track: 'Track', thruster: 'Thruster', cannon: 'Cannon', scatter: 'Scatter', mortar: 'Mortar', drill: 'Drill', railgun: 'Railgun',
  cluster: 'Cluster', howitzer: 'Howitzer', emp: 'EMP', flak: 'Flak', dome: 'Dome', repair: 'Repair bay',
};
const NO_ORDERS: ReadonlySet<PartId> = new Set<PartId>(['wheel', 'bigwheel', 'giantwheel', 'track', 'thruster', 'repair']);
const GUARDS: ReadonlySet<PartId> = new Set<PartId>(['flak', 'dome']);
export const isGuard = (kind: PartId): boolean => GUARDS.has(kind);
export const isWeapon = (kind: PartId): boolean => !GUARDS.has(kind) && !NO_ORDERS.has(kind);

export function laneOf(o: Order): LaneId {
  if (o.t === 'fire' || o.t === 'guard') return `p${o.part}`;
  if (o.t === 'tilt' || o.t === 'level') return 'lean';
  return o.t === 'overcharge' ? 'core' : o.t === 'drive' ? 'move' : o.t;
}

/** What moves the rig first, each in a row of its own as all of it may go on at once; then every weapon and defence in the order they were bolted on, the Core last. */
export function lanesOf(rig: Rig): Lane[] {
  const parts = rig.parts.filter(p => !NO_ORDERS.has(p.kind)).sort((a, b) => Number(isGuard(a.kind)) - Number(isGuard(b.kind)));
  const count = new Map<PartId, number>();
  for (const p of parts) count.set(p.kind, (count.get(p.kind) ?? 0) + 1);
  const seen = new Map<PartId, number>();
  const out: Lane[] = [{ id: 'move', name: 'Move' }, { id: 'hop', name: 'Hop' }, { id: 'brace', name: 'Brace' }, { id: 'lean', name: gearOf(rig).id === 'gyro' ? 'Balance' : 'Level' }];
  for (const p of parts) {
    const n = (seen.get(p.kind) ?? 0) + 1;
    seen.set(p.kind, n);
    out.push({ id: `p${p.at}`, name: PART_NAME[p.kind] + (count.get(p.kind)! > 1 ? ` ${n}` : ''), part: { at: p.at, kind: p.kind } });
  }
  out.push({ id: 'core', name: 'Core' });
  return out;
}

/** Close to upright, a lean becomes upright. */
export const UPRIGHT_SNAP = 7;
/** The lean for a handle in this direction (degrees, 0 right, 90 up): degrees from upright, right above 0. */
export function leanOf(angle: number): number {
  let to = 90 - angle;
  if (to < -180) to += 360;
  return Math.abs(to) <= UPRIGHT_SNAP ? 0 : Math.max(-90, Math.min(90, to));
}
export const leanText = (to: number): string => (to === 0 ? 'upright' : `${Math.abs(to)}° ${to > 0 ? 'right' : 'left'}`);

export const snap = (t: number, step: number): number => Math.round(t / step) * step;

/** Orders of one group get in each other's way. The jets work while the rig drives, for example, and a brace holds it still for as long as it lasts. */
export function groupOf(o: Order): string {
  return o.t === 'fire' || o.t === 'guard' ? `p${o.part}` : o.t === 'level' ? 'tilt' : o.t;
}

/** The parts of a drive during which the rig is braced and stands still. */
export function heldParts(items: readonly { o: Order }[], drive: { at: number; len: number }): Block[] {
  return items.flatMap(({ o }) => (o.t === 'brace' && o.at < drive.at + drive.len && o.at + o.len > drive.at ? [{ from: Math.max(o.at, drive.at), to: Math.min(o.at + o.len, drive.at + drive.len) }] : []));
}

/** Ticks from the start of an order until the next of its group can start: its length, or the reload. */
export function busyOf(o: Order, rig: Rig): number {
  if ('len' in o) return o.len;
  if (o.t === 'hop') return HOP_RELOAD;
  if (o.t === 'level') return gearOf(rig).reload || GYRO_TICKS;
  const part = o.t === 'fire' ? rig.parts.find(p => p.at === o.part) : undefined;
  return part ? PARTS[partIndex(part.kind)]!.reload : ROUND_TICKS;
}

/** The times the other orders of a group keep busy. */
export function blocksOf(items: readonly { id: number; o: Order }[], group: string, rig: Rig, except = -1): Block[] {
  return items.filter(i => i.id !== except && groupOf(i.o) === group)
    .map(i => ({ from: i.o.at, to: i.o.at + busyOf(i.o, rig) }))
    .sort((a, b) => a.from - b.from);
}

const free = (blocks: readonly Block[], from: number, to: number): boolean => blocks.every(b => to <= b.from || from >= b.to);

/**
 * The start nearest to `want`, on the steps, at which something `long` ticks long fits between the
 * blocks. `inside`: it must also end within the round (bars do, a reload need not). Null: nowhere.
 */
export function fitStart(blocks: readonly Block[], want: number, long: number, step: number, inside: boolean): number | null {
  const last = inside ? ROUND_TICKS - long : ROUND_TICKS - step;
  if (last < 0) return null;
  const ok = (t: number): boolean => t >= 0 && t <= last && free(blocks, t, t + long);
  // The edges of the blocks count too: a reload need not end on a step.
  const tries: number[] = [];
  for (let t = 0; t <= last; t += step) tries.push(t);
  for (const b of blocks) tries.push(b.to, b.from - long);
  let best: number | null = null;
  for (const t of tries) {
    if (!ok(t)) continue;
    const d = Math.abs(t - want);
    if (best === null || d < Math.abs(best - want) || (d === Math.abs(best - want) && t % step === 0)) best = t;
  }
  return best;
}

/** The guns (their joints) that could start a shot at `at` without getting in the way of their other shots. */
export function loadedAt(items: readonly { id: number; o: Order }[], rig: Rig, at: number): JointKey[] {
  return rig.parts.filter(p => isWeapon(p.kind) && free(blocksOf(items, `p${p.at}`, rig), at, at + PARTS[partIndex(p.kind)]!.reload)).map(p => p.at);
}

/** The first step from `from` on at which the most guns are loaded. Null: none is, all battle long. */
export function salvoTime(items: readonly { id: number; o: Order }[], rig: Rig, from: number): number | null {
  let best: number | null = null, most = 0;
  for (let t = snap(from, STEP); t < ROUND_TICKS; t += STEP) {
    const n = loadedAt(items, rig, t).length;
    if (n > most) { most = n; best = t; }
  }
  return best;
}

/** How long something that starts at `at` may last until the next block, or the end of the round. */
export function roomFrom(blocks: readonly Block[], at: number): number {
  let end = ROUND_TICKS;
  for (const b of blocks) if (b.from >= at && b.from < end) end = b.from;
  return end - at;
}

/** Length after a drag of the end to `to`: at least one step, at most what there is room for. */
export function dragLength(blocks: readonly Block[], at: number, to: number, step: number, most: number): number {
  return Math.max(step, Math.min(snap(to - at, step), roomFrom(blocks, at), most));
}

export const seconds = (ticks: number): string => (ticks / TICK_RATE).toFixed(1);
