// Writing to the database without an account (visits and reports of problems). Anybody can do that, so the rules bound how much of it there can be: a document
// has a numbered place of its day, like visits/2027-01-05-0417, and nobody can write over one that is there. A device takes a place at random, and another one
// if that is taken. What does not get out waits on the device. No DOM.

import type { KeyStore } from '../session/store';
import type { Scheduler } from '../session/scheduler';

/** How many places a day has (the same in firestore.rules), and how many of them a device tries. */
export const PLACES = { visits: { many: 3000, digits: 4, tries: 3 }, reports: { many: 100, digits: 2, tries: 6 } } as const;
export type Shelf = keyof typeof PLACES;
export type Answer = 'ok' | 'refused';
/** Where the database is. `host`: the stand-in on this computer. */
export interface Base { project: string; key: string; host?: string }

export const placeId = (shelf: Shelf, day: string, n: number): string => `${day}-${String(n).padStart(PLACES[shelf].digits, '0')}`;

/** Only characters that take one byte, so that the limit of the rules is one in bytes. It reads back the same. */
export const plainJson = (x: unknown): string => JSON.stringify(x).replace(/[\u007f-\uffff]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

/** The request that puts one new document there. */
export function placeRequest(base: Base, shelf: Shelf, id: string, fields: Readonly<Record<string, string | number>>): { url: string; body: string } {
  const root = `projects/${base.project}/databases/(default)/documents`;
  const values = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v }]));
  return { url: `${base.host ?? 'https://firestore.googleapis.com'}/v1/${root}:commit?key=${base.key}`, body: JSON.stringify({ writes: [{ update: { name: `${root}/${shelf}/${id}`, fields: values }, currentDocument: { exists: false } }] }) };
}

/** `post` gives the status of the answer, and throws without a network. A taken place and rules that are not in force look the same: both are refused. */
export async function putSomewhere(base: Base, shelf: Shelf, day: string, fields: Readonly<Record<string, string | number>>, post: (url: string, body: string) => Promise<number>, random: () => number = Math.random): Promise<Answer> {
  const { many, tries } = PLACES[shelf];
  for (let i = 0; i < tries; i++) {
    const n = Math.min(many - 1, Math.floor(random() * many));
    const { url, body } = placeRequest(base, shelf, placeId(shelf, day, n), fields), status = await post(url, body);
    if (status < 300) return 'ok';
    if (status >= 500) throw new Error(`${shelf}: ${status}`);
    // (Only these two can mean that the place is taken; the free limit, for one, is used up for every place.)
    if (status !== 403 && status !== 409) return 'refused';
  }
  return 'refused';
}

/** After a refusal it rests, like the sums of a day. */
const REFUSED_MS = 6 * 60 * 60_000, AGAIN_MS = 10 * 60_000;
export interface OutboxDeps<T> {
  store: KeyStore; sched: Scheduler; key: string;
  /** So many wait at most: the oldest goes. Older than `keepMs` they are thrown away. */
  most: number; keepMs: number;
  send(item: T): Promise<Answer>;
  ok(x: unknown): x is T;
  /** The store has no room: what can be left out of it. */
  less?(item: T): T;
  /** The player may have switched it off while something was on its way: then it does not come back. */
  on?(): boolean;
}
interface Waiting<T> { at: number; item: T }

/** What has to go out, and waits on the device while it cannot. */
export class Outbox<T> {
  private timer: unknown = null;
  private next = 0;
  constructor(private readonly d: OutboxDeps<T>) {}

  get waiting(): number { return this.read().length; }
  /** False: it waits, and goes out later by itself. */
  async put(item: T): Promise<boolean> {
    const at = this.d.sched.now();
    if (at < this.next) { this.keep([...this.read(), { at, item }]); this.plan(); return false; }
    return this.go({ at, item });
  }
  /** At the start of the page, and when the network is back (`now`). */
  plan(now = false): void {
    if (now && this.next <= this.d.sched.now() + AGAIN_MS) { this.stop(); this.next = 0; }
    if (this.timer !== null || this.read().length === 0) return;
    this.timer = this.d.sched.setTimeout(() => { this.timer = null; void this.later(); }, Math.max(4000, this.next - this.d.sched.now()));
  }
  clear(): void { this.stop(); this.d.store.remove(this.d.key); }
  private stop(): void { this.d.sched.clearTimeout(this.timer); this.timer = null; }

  private async later(): Promise<void> {
    const [w, ...rest] = this.read();
    if (!w) return;
    // Taken off before it goes: another tab, or this page opened anew, must not send it as well.
    this.keep(rest);
    if (await this.go(w)) this.plan();
  }
  private async go(w: Waiting<T>): Promise<boolean> {
    let rest = AGAIN_MS;
    try { if (await this.d.send(w.item) === 'ok') return true; rest = REFUSED_MS; } catch { /* no network */ }
    this.next = this.d.sched.now() + rest;
    if (this.d.on?.() === false) return false;
    this.keep([w, ...this.read()]);
    this.plan();
    return false;
  }
  private read(): Waiting<T>[] {
    let x: unknown = null;
    try { x = JSON.parse(this.d.store.get(this.d.key) ?? 'null'); } catch { /* begins anew */ }
    const now = this.d.sched.now();
    return Array.isArray(x) ? x.filter((w): w is Waiting<T> => typeof w === 'object' && w !== null && typeof (w as Waiting<T>).at === 'number' && Math.abs(now - (w as Waiting<T>).at) < this.d.keepMs && this.d.ok((w as Waiting<T>).item)) : [];
  }
  private keep(all: Waiting<T>[]): void {
    const { store, key, less } = this.d, list = [...all].sort((a, b) => a.at - b.at).slice(-this.d.most);
    if (list.length === 0) { store.remove(key); return; }
    if (!store.set(key, JSON.stringify(list)) && less) { store.forget?.(key); store.set(key, JSON.stringify(list.map(w => ({ at: w.at, item: less(w.item) })))); }
  }
}

