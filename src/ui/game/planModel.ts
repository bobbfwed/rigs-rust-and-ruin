// The plan being made: what is built and ordered and where the rig is sent, with undo and redo. It decides nothing
// about the game: every change goes through the rules, and a change they refuse leaves the plan as it was.
// The orders that move the rig are not made by the player: the way to the stops is worked out in the background
// (way.ts) and handed in here with `takeRoute`. They count only for the rig they were worked out for.

import { Draft, applyBuild, buildRules, checkPlan, partIndex, PARTS } from '../../sim/index';
import type { BuildOp, MatchState, Order, Plan, Refusal, Result, Rig, Stop } from '../../sim/index';
import { shorten } from '../../campaign';
import { isMove } from './timelineMath';

/** An order with a name of its own, so that it stays the same one while it is moved about. */
export interface OrderItem { readonly id: number; readonly o: Order }
export interface StopItem extends Stop { readonly id: number }
/** `old`: orders for moving that came without stops, from an older page. */
interface Snap { readonly build: readonly BuildOp[]; readonly items: readonly OrderItem[]; readonly stops: readonly StopItem[]; readonly old: readonly Order[] }

const HISTORY = 300;
const NONE: readonly Order[] = [];
const NOTHING: Snap = { build: [], items: [], stops: [], old: NONE };

/** Everything about a rig that decides how it moves. (Turning a gun on its mount or mending does not.) */
export const shapeOf = (rig: Rig): string => JSON.stringify([rig.beams.map(b => [b.a, b.b, b.mat]), rig.parts.map(p => [p.at, p.kind]), rig.gear ?? '', rig.engine ?? 0, rig.tread ?? 0]);

/** Of the orders of another round those that can be taken over: where to go was for another place, and is worked out anew. */
export const ownOrders = (orders: readonly Order[]): Order[] => orders.filter(o => !isMove(o));

/** Those of these steps that can still be built, for a mission that has changed since they were kept. `lost`: how many cannot. */
export function stillBuilds(state: MatchState, seat: number, build: readonly BuildOp[]): { build: BuildOp[]; lost: number } {
  const rig = state.rigs[seat];
  if (!rig) return { build: [], lost: 0 };
  const draft = new Draft(rig, buildRules(state)), kept = build.filter(op => draft.try(op) === null);
  return { build: kept, lost: build.length - kept.length };
}

/** In a mission the steps of all tries add up. From this many on they are gone through for those that came to nothing; and again after so many more. */
const LONG = 300, LONGER = 50;

export class PlanModel {
  /** The rig as it stands with everything built so far. A new object after every change of it. */
  rig: Rig;
  /** Goes up with every change of the plan. */
  version = 0;
  /** Goes up when the rig changed. */
  built = 0;
  /** Goes up when the battle would go another way: a new stop alone does not do that, the way to it does. */
  fight = 0;

  private now: Snap = NOTHING;
  private past: Snap[] = [];
  private future: Snap[] = [];
  private tag: string | null = null;
  private nextId = 1;
  /** Auto-upright in the battle. A switch of the player's, not a step of the plan: undo leaves it alone. */
  private upright = true;
  private route: { shape: string; orders: readonly Order[] } | null = null;
  private shape: { rig: Rig; text: string } | null = null;

  constructor(readonly state: MatchState, readonly seat: number, draft: Plan | null = null) {
    this.rig = state.rigs[seat]!;
    if (!draft) return;
    // A plan that comes back (after a reload, or from the host) is judged as a whole. If its orders no
    // longer hold, the building may still.
    const whole = checkPlan(state, seat, draft);
    const build = whole.ok ? whole.value.build : draft.build;
    const rig = applyBuild(state, seat, build);
    if (!rig.ok) return;
    this.rig = rig.value;
    const bare = whole.ok ? null : checkPlan(state, seat, { ...draft, build, orders: [] });
    // (A plan with orders that do not fit any more keeps those that do.)
    const orders = whole.ok ? whole.value.orders : bare?.ok && Array.isArray(draft.orders) ? draft.orders.flatMap((o) => { const r = checkPlan(state, seat, { build, orders: [o] }); return r.ok ? r.value.orders : []; }) : [];
    const stops = ((whole.ok ? whole.value.stops : bare?.ok ? bare.value.stops : undefined) ?? []).map(s => this.stop(s)), moves = orders.filter(isMove);
    if (stops.length) this.route = { shape: this.shapeNow, orders: moves };
    this.now = { build, items: this.fit(build, rig.value, orders.filter(o => !isMove(o)).map(o => this.item(o))), stops, old: stops.length ? NONE : moves };
  }

  /**
   * What undo takes back at first. `old`: the plan of the last try at the same mission, if the page still has it. Without it every
   * step that was kept can be taken back by itself.
   */
  remember(old: PlanModel | null): void {
    const { build } = this.now;
    const same = (steps: readonly BuildOp[]): boolean => JSON.stringify(steps) === JSON.stringify(build);
    if (old && (same(old.now.build) || same(shorten(this.state, this.seat, old.now.build)))) { this.past = [...old.past]; this.future = [...old.future]; return; }
    this.past = build.map((_, i) => ({ ...NOTHING, build: build.slice(0, i) })).slice(-HISTORY);
  }

  get build(): readonly BuildOp[] { return this.now.build; }
  /** Shots, Brace, defences and the overcharge. */
  get items(): readonly OrderItem[] { return this.now.items; }
  get stops(): readonly StopItem[] { return this.now.stops; }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }
  get empty(): boolean { return this.now.build.length === 0 && this.now.items.length === 0 && this.now.stops.length === 0 && this.now.old.length === 0; }

  get auto(): boolean { return this.upright; }
  /** The player flips the switch: the battle, and with it the way, may go another way. */
  setAuto(on: boolean): void {
    if (on === this.upright) return;
    this.upright = on;
    this.route = null;
    this.version++; this.fight++;
  }
  /** As it is set on this device, when the round begins. (No change of the plan: a kept plan may still be on its way from the host. `hasNews` in sending.ts sees to it that the host hears of it in time.) */
  beginAuto(on: boolean): void { this.upright = on; }

  private get shapeNow(): string { if (this.shape?.rig !== this.rig) this.shape = { rig: this.rig, text: shapeOf(this.rig) }; return this.shape.text; }

  /** The orders that move the rig, as far as they are for this very rig. */
  get moves(): readonly Order[] { return !this.now.stops.length ? this.now.old : this.route?.shape === this.shapeNow ? this.route.orders : NONE; }
  /** There are stops, but no way that was worked out for this rig. */
  get wayless(): boolean { return this.now.stops.length > 0 && this.route?.shape !== this.shapeNow; }
  /** What the way depends on: the same text, the same way. */
  get wayKey(): string { return this.now.stops.length ? JSON.stringify([this.now.stops.map(s => [s.x, s.y, s.wait]), this.now.build, this.now.items.map(i => i.o), this.upright]) : ''; }

  /** The way to the stops of the plan as it stands. No step for undo. False if the rules do not take it. */
  takeRoute(orders: readonly Order[]): boolean {
    if (!this.now.stops.length || !this.legal(this.now.build, this.now.items, orders)) return false;
    const same = JSON.stringify(this.moves) === JSON.stringify(orders) && !this.wayless;
    this.route = { shape: this.shapeNow, orders };
    if (!same) { this.version++; this.fight++; }
    return true;
  }

  /** The plan as it goes to the host: plain data, orders by time. */
  plan(): Plan {
    const orders = [...this.now.items.map(i => i.o), ...this.moves].map(o => ({ ...o })).sort((a, b) => a.at - b.at), build = this.now.build.map(op => ({ ...op }));
    return { build, orders, ...(this.now.stops.length ? { stops: this.now.stops.map(({ x, y, wait }) => ({ x, y, wait })) } : {}), ...(this.upright ? {} : { auto: false as const }) };
  }

  item(o: Order): OrderItem { return { id: this.nextId++, o }; }
  get(id: number | null): OrderItem | null { return this.now.items.find(i => i.id === id) ?? null; }
  stop(s: Stop): StopItem { return { id: this.nextId++, x: Math.round(s.x), y: Math.round(s.y), wait: Math.round(s.wait) }; }

  /** What a change would cost (below 0: money back) or why it is refused. Changes nothing. */
  quote(...ops: BuildOp[]): { ok: true; cost: number; rig: Rig } | Refusal {
    const r = applyBuild(this.state, this.seat, [...this.now.build, ...ops]);
    return r.ok ? { ok: true, cost: this.rig.credits - r.value.credits, rig: r.value } : r;
  }

  private legal(build: readonly BuildOp[], items: readonly OrderItem[], moves: readonly Order[] = []): boolean {
    const r = checkPlan(this.state, this.seat, { build: [...build], orders: [...items.map(i => i.o), ...moves] });
    return r.ok && r.value.orders.length === items.length + moves.length;
  }

  /**
   * The orders that are still possible with this building. What a changed rig cannot do any more goes: orders for
   * parts that are gone or have become something else; then whatever else the rules refuse.
   */
  private fit(build: readonly BuildOp[], rig: Rig, items: readonly OrderItem[]): OrderItem[] {
    const left = items.filter(({ o }) => {
      if (o.t !== 'fire' && o.t !== 'guard') return true;
      const kind = rig.parts.find(p => p.at === o.part)?.kind;
      return kind !== undefined && (o.t === 'fire' ? PARTS[partIndex(kind)]!.shell !== undefined : kind === 'flak' || kind === 'dome');
    });
    if (checkPlan(this.state, this.seat, { build: [...build], orders: left.map(i => i.o) }).ok) return left;
    // (Another weapon in the same place loads for longer, for example.) By time, whatever still goes with what is before it.
    const kept: OrderItem[] = [];
    for (const i of [...left].sort((a, b) => a.o.at - b.o.at)) if (checkPlan(this.state, this.seat, { build: [...build], orders: [...kept, i].map(k => k.o) }).ok) kept.push(i);
    return left.filter(i => kept.includes(i));
  }

  private long = LONG;
  /** The same building in fewer steps, before there are more than the rules take. */
  private short(build: readonly BuildOp[]): readonly BuildOp[] {
    if (this.state.mission === undefined || build.length < this.long) return build;
    const out = shorten(this.state, this.seat, build);
    this.long = Math.max(LONG, out.length + LONGER);
    return out;
  }

  /** Builds. Orders that the rig cannot carry out any more go too: `dropped` says how many. */
  change(...ops: BuildOp[]): { ok: true; dropped: number } | Refusal {
    const build = this.short([...this.now.build, ...ops]);
    const r = applyBuild(this.state, this.seat, build);
    if (!r.ok) return r;
    // (Too many steps, for example: refused here, not only when the plan is handed in.)
    const alone = checkPlan(this.state, this.seat, { build, orders: [] });
    if (!alone.ok) return alone;
    const items = this.fit(build, r.value, this.now.items), dropped = this.now.items.length - items.length;
    const old = this.now.old.length && shapeOf(r.value) === this.shapeNow ? this.now.old : NONE;
    this.push({ ...this.now, build, items, old }, null);
    this.rig = r.value;
    this.built++;
    return { ok: true, dropped };
  }

  /**
   * Replaces the orders. Steps with the same `tag` in a row (a drag) count as one for undo; `seal` ends
   * such a row.
   */
  setItems(items: readonly OrderItem[], tag: string | null = null): Result<null> {
    return this.set(this.now.build, items, tag);
  }

  /** The same with the building changed too: turning a gun while it is aimed is one step of undo. */
  set(build: readonly BuildOp[], items: readonly OrderItem[], tag: string | null = null): Result<null> {
    if (build !== this.now.build) build = this.short(build);
    const r = checkPlan(this.state, this.seat, { build: [...build], orders: items.map(i => i.o) });
    if (!r.ok) return r;
    if (r.value.orders.length !== items.length) return { ok: false, code: 'DROPPED', message: 'This order is not possible.' };
    const rebuilt = build !== this.now.build ? applyBuild(this.state, this.seat, build) : null;
    if (rebuilt && !rebuilt.ok) return rebuilt;
    this.push({ ...this.now, build, items }, tag);
    if (rebuilt) { this.rig = rebuilt.value; this.built++; }
    return { ok: true, value: null };
  }

  add(o: Order, tag: string | null = null): Result<number> {
    const item = this.item(o);
    const r = this.setItems([...this.now.items, item], tag);
    return r.ok ? { ok: true, value: item.id } : r;
  }

  replace(id: number, o: Order, tag: string | null = null): Result<null> {
    return this.setItems(this.now.items.map(i => (i.id === id ? { id, o } : i)), tag);
  }

  /** Always possible. */
  remove(id: number): void {
    const items = this.now.items.filter(i => i.id !== id);
    if (items.length === this.now.items.length || this.setItems(items).ok) return;
    this.push({ ...this.now, items: this.fit(this.now.build, this.rig, items) }, null);
  }

  /** Where the rig is sent. None: it stays where it is, whatever orders came from elsewhere. */
  setStops(stops: readonly StopItem[], tag: string | null = null): void { this.push({ ...this.now, stops, old: NONE }, tag); }

  /** Orders from another round: those that still fit this rig, one by one, without those for moving (it stands elsewhere now). Returns how many were taken. */
  takeOrders(orders: readonly Order[]): number {
    let items: OrderItem[] = [];
    for (const o of ownOrders(orders).sort((a, b) => a.at - b.at)) {
      const next = [...items, this.item({ ...o })];
      if (this.legal(this.now.build, next)) items = next;
    }
    if (items.length) this.push({ ...this.now, items }, null);
    return items.length;
  }

  seal(): void { this.tag = null; }

  undo(): boolean { return this.travel(this.past, this.future); }
  redo(): boolean { return this.travel(this.future, this.past); }

  private travel(from: Snap[], to: Snap[]): boolean {
    const s = from.pop();
    if (!s) return false;
    to.push(this.now);
    const rebuilt = s.build !== this.now.build, was = this.now, moves = this.moves;
    this.now = s;
    this.tag = null;
    if (!s.stops.length) this.route = null;
    this.version++;
    if (rebuilt) {
      const r = applyBuild(this.state, this.seat, s.build);
      if (r.ok) this.rig = r.value;
      this.built++;
    }
    if (rebuilt || was.items !== s.items || this.moves !== moves) this.fight++;
    return true;
  }

  /** Counts the changes that undo would take back. */
  steps = 0;

  private push(next: Snap, tag: string | null): void {
    this.steps++;
    if (tag === null || tag !== this.tag) {
      this.past.push(this.now);
      if (this.past.length > HISTORY) this.past.shift();
    }
    this.tag = tag;
    this.future = [];
    const was = this.now, moves = this.moves;
    this.now = next;
    if (!next.stops.length) this.route = null;
    this.version++;
    if (was.build !== next.build || was.items !== next.items || this.moves !== moves) this.fight++;
  }
}
