// The way to the player's stops, worked out in the background, a few milliseconds at a time: always for the plan as it
// stands now, whatever was asked before is given up. Until it is there the last one stays, and what comes out of it
// never asks for another one. What it comes to in words, and in bars for the timeline.

import { COMBAT_TICKS } from '../../sim/index';
import type { BuildOp, Order, Stop } from '../../sim/index';
import { reachSteps, routeSteps } from '../../route/index';
import type { Leg, Route } from '../../route/index';
import { shapeOf } from './planModel';
import type { PlanModel, StopItem } from './planModel';

/** The longest wait at a stop, in ticks. */
export const WAIT_MOST = 600;
/** Further than this from where it arrived, in units, it waits no longer; and the ticks it takes to get there. */
const STAYS = 40, LEAVES = 37;
/** Ways kept, so that undo and redo need no thinking. */
const KEEP = 16;

/** A fault in there must neither stop the page nor stay hidden from the checks. */
// eslint-disable-next-line no-console
const complain = (e: unknown): void => { console.error(e); };

/** `late`: the plan was handed in with an older way; this one came afterwards and changes nothing any more. */
export interface Found { key: string; route: Route; stops: readonly StopItem[]; late?: true }
export type BarKind = Leg['how'] | 'wait';
/** `left`: it drives to the left. */
export interface WayBar { how: BarKind; from: number; to: number; left?: true }

export class Way {
  /** The way last worked out: that of the plan, or (see `stale`) of one a moment ago. */
  found: Found | null = null;
  private seen = -1;
  private key = '';
  private from = 0;
  private job: { key: string; stops: readonly StopItem[]; steps: Generator<void, Route> } | null = null;
  private readonly kept = new Map<string, Found>();

  constructor(private readonly model: PlanModel) {}

  /**
   * The plan is with the host: what is worked out from now on is only for the picture, and never changes the plan. If it is
   * not what was handed in, the picture keeps to that: it is what the battle will do.
   */
  set handedIn(on: boolean) {
    if (this.sealed === on) return;
    this.sealed = on;
    // (Taken back: now the way that came too late counts after all.)
    if (!on && this.found?.late) { this.found = null; this.key = ''; this.seen = -1; this.look(0); }
  }
  private sealed = false;

  /** The plan has changed since the way was worked out. */
  get stale(): boolean { this.look(0); return this.key !== '' && this.found?.key !== this.key; }

  /** `wait`: ms during which nothing else must change before it begins (while a flag is being dragged). */
  look(wait: number): void {
    const m = this.model;
    if (this.seen === m.version) return;
    this.seen = m.version;
    const key = m.wayKey;
    // (The same places, but perhaps other flags: one taken away, and another set right there.)
    if (key === this.key) { if (this.found?.key === key) this.found = { ...this.found, stops: m.stops }; return; }
    this.key = key;
    this.job = null;
    this.from = performance.now() + wait;
    const old = this.kept.get(key);
    if (key === '') this.found = null; else if (old) this.take(old);
  }

  private take(way: Found): void {
    // (A way that was kept may be from other flags in the same places.)
    let f: Found = { key: way.key, route: way.route, stops: this.model.stops };
    if (this.sealed) {
      this.keep(f);
      this.found = JSON.stringify(f.route.orders) === JSON.stringify(this.model.moves) ? f : { ...f, late: true };
      return;
    }
    // (The way must never cost the player the rest of the plan.)
    if (!this.model.takeRoute(f.route.orders)) {
      complain(new Error(`These orders for moving are against the rules: ${JSON.stringify(f.route.orders)}`));
      f = { ...f, route: { orders: [], legs: [], path: new Float32Array(0), arrive: f.stops.map(() => null), why: 'way', nearer: false } };
      this.model.takeRoute([]);
    }
    this.found = f;
    this.keep(f);
    this.seen = this.model.version;
  }
  private keep(f: Found): void {
    this.kept.delete(f.key);
    this.kept.set(f.key, f);
    if (this.kept.size > KEEP) this.kept.delete(this.kept.keys().next().value!);
  }

  /** True when a way has just been found. */
  work(now: number, ms: number): boolean {
    if (!this.stale || now < this.from) return false;
    const m = this.model;
    if (!this.job) {
      const { build, orders, auto } = m.plan(), mine = new Set<Order['t']>(['fire', 'brace', 'guard', 'overcharge']);
      this.job = { key: this.key, stops: m.stops, steps: routeSteps(m.state, m.seat, { build, orders: orders.filter(o => mine.has(o.t)), ...(auto === false ? { auto } : {}) }, m.stops.map(({ x, y, wait }): Stop => ({ x, y, wait }))) };
    }
    const { key, stops, steps } = this.job, until = performance.now() + ms;
    let route: Route | null = null;
    try {
      do { const r = steps.next(); if (r.done) { route = r.value; break; } } while (performance.now() < until);
    } catch (e) {
      complain(e);
      route = { orders: [], legs: [], path: new Float32Array(0), arrive: stops.map(() => null), why: 'way', nearer: false };
    }
    if (!route) return false;
    this.job = null;
    this.take({ key, route, stops });
    return true;
  }

  /** What is known of a stop: when the rig is there (null: it does not get there); undefined: not worked out for this stop yet. */
  arrival(id: number): number | null | undefined {
    const f = this.found, i = f && !f.late ? f.stops.findIndex(s => s.id === id) : -1;
    return i < 0 ? undefined : f!.route.arrive[i];
  }

  /** The first stop that is missed, and why. */
  get missed(): { id: number; why: Exclude<Route['why'], null>; nearer: boolean } | null {
    const f = this.found, i = f && !f.late ? f.route.arrive.indexOf(null) : -1;
    return i < 0 ? null : { id: f!.stops[i]!.id, why: f!.route.why ?? 'way', nearer: f!.route.nearer };
  }

  /**
   * How long it really waits at a stop: in the air less than asked for, if it could not come down safely after that. (While that
   * is being worked out: as asked for.)
   */
  waits(id: number): number {
    const wait = this.model.stops.find(s => s.id === id)?.wait ?? 0, at = this.arrival(id), p = this.found?.route.path;
    if (wait <= 0 || at == null || !p || this.stale) return wait;
    const last = p.length / 2 - 1, asked = Math.min(wait, last - at);
    let t = at;
    while (t < last && t - at < asked && Math.hypot(p[t * 2]! - p[at * 2]!, p[t * 2 + 1]! - p[at * 2 + 1]!) < STAYS) t++;
    if (t - at >= asked - 12) return wait;
    // (It needs a moment to get out of the place it leaves; less than a quarter of a second is no wait.)
    const real = t - at - LEAVES;
    return real < 15 ? 0 : real;
  }

  /** For the timeline. */
  get bars(): WayBar[] {
    const f = this.found;
    if (!f || f.late) return barsOf(this.model.moves);
    const waits = f.stops.flatMap((s, i): WayBar[] => {
      const at = f.route.arrive[i], wait = this.waits(s.id);
      return at != null && wait > 0 ? [{ how: 'wait', from: at, to: Math.min(COMBAT_TICKS, at + wait) }] : [];
    });
    const p = f.route.path, x = (t: number): number => p[Math.min(p.length / 2 - 1, t) * 2] ?? 0;
    return [...f.route.legs.map((l): WayBar => (l.how === 'drive' && x(l.to) < x(l.from) ? { ...l, left: true } : l)), ...waits].sort((a, b) => a.from - b.from);
  }
}

/** The same from orders alone, where nothing else is known: in the battle, or in a plan from an older page. */
export function barsOf(orders: readonly Order[]): WayBar[] {
  const out: WayBar[] = [];
  let fly: WayBar | null = null;
  for (const o of [...orders].sort((a, b) => a.at - b.at)) {
    if (o.t === 'drive') out.push({ how: 'drive', from: o.at, to: o.at + o.len, ...(o.dir < 0 ? { left: true as const } : {}) });
    else if (o.t === 'hop') out.push({ how: 'hop', from: o.at, to: Math.min(COMBAT_TICKS, o.at + 60) });
    else if (o.t === 'burn') {
      // (An autopilot burns in many short bars.)
      if (fly && o.at - fly.to < 90) fly.to = Math.max(fly.to, o.at + o.len); else out.push(fly = { how: 'fly', from: o.at, to: o.at + o.len });
    }
  }
  return out;
}

/** The ground that a rig of this shape can probably get to, worked out when it is first asked for. */
export class Reach {
  points: Float32Array | null = null;
  private shape = '';
  private built = -1;
  private steps: Generator<void, Float32Array> | null = null;

  constructor(private readonly model: PlanModel) {}

  /** True when it has just been worked out. */
  work(ms: number): boolean {
    const m = this.model;
    if (this.built !== m.built) {
      this.built = m.built;
      const shape = shapeOf(m.rig);
      if (shape !== this.shape) { this.shape = shape; this.points = null; this.steps = reachSteps(m.state, m.seat, m.build as BuildOp[]); }
    }
    if (!this.steps) return false;
    const until = performance.now() + ms;
    try {
      do { const r = this.steps.next(); if (r.done) { this.points = r.value; this.steps = null; return true; } } while (performance.now() < until);
    } catch (e) { complain(e); this.steps = null; }
    return false;
  }

  /** Whether a place is on it, or close by; null: not known yet. */
  has(x: number, y: number): boolean | null {
    const p = this.points;
    if (!p) return null;
    for (let i = 0; i < p.length; i += 2) if (Math.abs(p[i]! - x) < 40 && Math.abs(p[i + 1]! - y) < 60) return true;
    return false;
  }
}

/**
 * Why a stop is not reached, and what the rig does instead: two short sentences, for a phone as well. `jets`: thrusters on the rig; `up`: how much
 * higher the stop is than where the rig gets to; `nearer`: it goes nearer to it all the same; `hangs`: it was to stay in the air there for a while.
 */
export function whyText(why: Exclude<Route['why'], null>, flies: boolean, jets: number, up: number, nearer: boolean, hangs = false): string {
  return `${why === 'fuel' && hangs ? 'Not enough fuel to hover there that long' : reason(why, flies, jets, up)}. ${nearer ? 'It goes as near as it can.' : 'It stays where it is.'}`;
}
function reason(why: Exclude<Route['why'], null>, flies: boolean, jets: number, up: number): string {
  switch (why) {
    case 'time': return 'Too far for one battle';
    case 'fuel': return flies ? 'Not enough fuel: more tanks would help' : 'Not enough jump fuel';
    case 'fall': return 'It would tip over or fall on the way';
    case 'place': return 'It cannot stand there';
    case 'way': return `No way ${up > 60 ? 'up ' : up < -60 ? 'down ' : ''}there${flies ? ' for this rig' : ` without ${jets > 0 ? 'more ' : ''}thrusters`}`;
  }
}
