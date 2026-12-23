// The plan being made: what is built and ordered, with undo and redo. It decides nothing about the
// game: every change goes through the rules, and a change they refuse leaves the plan as it was.

import { applyBuild, checkPlan } from '../../sim/index';
import type { BuildOp, MatchState, Order, Plan, Refusal, Result, Rig } from '../../sim/index';

/** An order with a name of its own, so that it stays the same one while it is moved about. */
export interface OrderItem { readonly id: number; readonly o: Order }
interface Snap { readonly build: readonly BuildOp[]; readonly items: readonly OrderItem[] }

const HISTORY = 300;

export class PlanModel {
  /** The rig as it stands with everything built so far. A new object after every change of it. */
  rig: Rig;
  /** Goes up with every change of the plan. */
  version = 0;
  /** Goes up when the rig changed. */
  built = 0;

  private now: Snap = { build: [], items: [] };
  private past: Snap[] = [];
  private future: Snap[] = [];
  private tag: string | null = null;
  private nextId = 1;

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
    this.now = { build, items: whole.ok ? whole.value.orders.map(o => this.item(o)) : [] };
  }

  get build(): readonly BuildOp[] { return this.now.build; }
  get items(): readonly OrderItem[] { return this.now.items; }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }
  get empty(): boolean { return this.now.build.length === 0 && this.now.items.length === 0; }

  /** The plan as it goes to the host: plain data, orders by time. */
  plan(): Plan {
    const orders = this.now.items.map(i => ({ ...i.o })).sort((a, b) => a.at - b.at);
    return { build: this.now.build.map(op => ({ ...op })), orders };
  }

  item(o: Order): OrderItem { return { id: this.nextId++, o }; }
  get(id: number | null): OrderItem | null { return this.now.items.find(i => i.id === id) ?? null; }

  /** What a change would cost (below 0: money back) or why it is refused. Changes nothing. */
  quote(...ops: BuildOp[]): { ok: true; cost: number; rig: Rig } | Refusal {
    const r = applyBuild(this.state, this.seat, [...this.now.build, ...ops]);
    return r.ok ? { ok: true, cost: this.rig.credits - r.value.credits, rig: r.value } : r;
  }

  /** Builds. Orders for parts that are gone go too; `dropped` says how many. */
  change(...ops: BuildOp[]): { ok: true; dropped: number } | Refusal {
    const build = [...this.now.build, ...ops];
    const r = applyBuild(this.state, this.seat, build);
    if (!r.ok) return r;
    const items = this.now.items.filter(i => !('part' in i.o) || r.value.parts.some(p => p.at === (i.o as { part: number }).part));
    const dropped = this.now.items.length - items.length;
    this.push({ build, items }, null);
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
    const r = checkPlan(this.state, this.seat, { build, orders: items.map(i => i.o) });
    if (!r.ok) return r;
    if (r.value.orders.length !== items.length) return { ok: false, code: 'DROPPED', message: 'This order is not possible.' };
    const rebuilt = build !== this.now.build ? applyBuild(this.state, this.seat, build) : null;
    if (rebuilt && !rebuilt.ok) return rebuilt;
    this.push({ build, items }, tag);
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

  remove(id: number): void { this.setItems(this.now.items.filter(i => i.id !== id)); }

  /** Orders from another round: those that still fit this rig, one by one. Returns how many were taken. */
  takeOrders(orders: readonly Order[]): number {
    let items: OrderItem[] = [];
    for (const o of [...orders].sort((a, b) => a.at - b.at)) {
      const next = [...items, this.item({ ...o })];
      const r = checkPlan(this.state, this.seat, { build: this.now.build, orders: next.map(i => i.o) });
      if (r.ok && r.value.orders.length === next.length) items = next;
    }
    if (items.length) this.push({ build: this.now.build, items }, null);
    return items.length;
  }

  seal(): void { this.tag = null; }

  undo(): boolean { return this.travel(this.past, this.future); }
  redo(): boolean { return this.travel(this.future, this.past); }

  private travel(from: Snap[], to: Snap[]): boolean {
    const s = from.pop();
    if (!s) return false;
    to.push(this.now);
    const rebuilt = s.build !== this.now.build;
    this.now = s;
    this.tag = null;
    this.version++;
    if (rebuilt) {
      const r = applyBuild(this.state, this.seat, s.build);
      if (r.ok) this.rig = r.value;
      this.built++;
    }
    return true;
  }

  private push(next: Snap, tag: string | null): void {
    if (tag === null || tag !== this.tag) {
      this.past.push(this.now);
      if (this.past.length > HISTORY) this.past.shift();
    }
    this.tag = tag;
    this.future = [];
    this.now = next;
    this.version++;
  }
}
