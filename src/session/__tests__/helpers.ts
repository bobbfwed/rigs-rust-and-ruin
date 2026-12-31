// Shared fixtures for the session tests: a controllable clock, in-memory connections, and a table of
// players who each run the battles in their own (pretend) browser.

import type { Plan } from '../../sim/types';
import { BattleRunner } from '../battleRun';
import { ClientSession } from '../clientSession';
import { fakeRules } from '../fakeRules';
import type { HostOptions } from '../hostSession';
import { HostSession } from '../hostSession';
import type { MemoryConn } from '../memoryConn';
import { memoryPair } from '../memoryConn';
import type { Room, RoomSettings } from '../room';
import type { GameRules } from '../rules';
import type { Scheduler } from '../scheduler';

/** Let every in-flight message and reply be delivered. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) await new Promise<void>(r => setImmediate(r));
}

/** A clock that only moves when the test says so. */
export class ManualScheduler implements Scheduler {
  t = 1_000_000;
  private seq = 0;
  private readonly timers = new Map<number, { at: number; fn: () => void }>();

  now(): number { return this.t; }
  setTimeout(fn: () => void, ms: number): unknown {
    const id = ++this.seq;
    this.timers.set(id, { at: this.t + Math.max(0, ms), fn });
    return id;
  }
  clearTimeout(h: unknown): void { this.timers.delete(h as number); }
  get pending(): number { return this.timers.size; }

  private earliest(limit: number): [number, { at: number; fn: () => void }] | null {
    let best: [number, { at: number; fn: () => void }] | null = null;
    for (const entry of this.timers) {
      if (entry[1].at > limit) continue;
      if (!best || entry[1].at < best[1].at || (entry[1].at === best[1].at && entry[0] < best[0])) best = entry;
    }
    return best;
  }

  private fire(entry: [number, { at: number; fn: () => void }]): void {
    this.timers.delete(entry[0]);
    this.t = Math.max(this.t, entry[1].at);
    entry[1].fn();
  }

  /** Move the clock forward, firing due timers in order and letting messages settle. */
  async advance(ms: number): Promise<void> {
    const end = this.t + ms;
    for (;;) {
      const next = this.earliest(end);
      if (!next) break;
      this.fire(next);
      await settle();
    }
    this.t = end;
    await settle();
  }

  /** Fires what is due, without waiting for messages. */
  flushSync(): void { for (let n = this.earliest(this.t); n; n = this.earliest(this.t)) this.fire(n); }

  /** Fire the timers that are already due without moving the clock. */
  async flushDue(): Promise<void> {
    for (let i = 0; i < 10_000; i++) {
      const next = this.earliest(this.t);
      if (!next) break;
      this.fire(next);
      await settle();
    }
    await settle();
  }
}

/** The battles of these tests advance in larger steps than a page's. */
const FRAME_MS = 200;

export const tok = (name: string): string => `tok-${name.toLowerCase().replace(/\s/g, '')}-0123456789`;

/** A plan that says who made it (the fake rules look only at its text, so any mark will do). */
export function planOf(mark: number): Plan {
  return { build: [], orders: [{ t: 'hop', at: mark, angle: 45, power: 50 }] };
}

export interface Joined {
  client: ClientSession;
  runner: BattleRunner;
  hostEnd: MemoryConn;
  clientEnd: MemoryConn;
  sched: ManualScheduler;
  /** Everything this client was ever sent, as text. */
  heard: string[];
  /** The host session on this client's page, once it has taken over. */
  hosts: { now: HostSession | null };
}

/** An in-memory link to the host; everything the host sends on it is noted in `heard`. */
export function link(host: HostSession, heard: string[] = []): { hostEnd: MemoryConn; clientEnd: MemoryConn } {
  const [hostEnd, clientEnd] = memoryPair();
  const send = hostEnd.send.bind(hostEnd);
  hostEnd.send = (m): void => { heard.push(JSON.stringify(m)); send(m); };
  host.accept(hostEnd);
  return { hostEnd, clientEnd };
}

/** The clock a host session of these tests runs on. */
const clocks = new WeakMap<HostSession, ManualScheduler>();
export function clockOf(host: HostSession): ManualScheduler {
  const c = clocks.get(host);
  if (!c) throw new Error('clockOf: not a host made by these helpers');
  return c;
}

/**
 * How long the work of a page takes in these tests: nothing. With a real clock, the few milliseconds a page may
 * work in one go would make the course of a battle depend on how busy this computer is.
 */
const NO_WORK = (): number => 0;

export interface JoinOptions { publicRoom?: boolean; rules?: GameRules; frameMs?: number; appVersion?: string; now?: () => number }

/** Connect a remote client over an in-memory pair whose ends the test can control. */
export function join(host: HostSession, name: string, token = tok(name), opts: JoinOptions = {}): Joined {
  const sched = clockOf(host);
  const heard: string[] = [];
  const ends = link(host, heard);
  const rules = opts.rules ?? fakeRules;
  const client = new ClientSession(ends.clientEnd, { name, token, scheduler: sched, ...opts, rules });
  const hosts: Joined['hosts'] = { now: null };
  return { client, runner: new BattleRunner(client, rules, { scheduler: sched, frameMs: opts.frameMs ?? FRAME_MS, workClock: NO_WORK, desk: () => hosts.now }), sched, heard, hosts, ...ends };
}

/** Reconnect an existing client over a fresh pair (its page reconnects by itself). */
export function rejoin(host: HostSession, j: Joined, opts: { playHere?: boolean; quiet?: boolean } = {}): Joined {
  const ends = link(host, j.heard);
  j.client.reattach(ends.clientEnd, opts);
  return Object.assign(j, ends);
}

/** A host session on `sched`, with the host player's own client and battle runner. */
export function hostOn(sched: ManualScheduler, opts: Partial<HostOptions> = {}): { host: HostSession; me: ClientSession; runner: BattleRunner } {
  const host = new HostSession({ code: 'KQMTV', hostName: 'Ann', hostToken: tok('ann'), rules: fakeRules, scheduler: sched, workClock: NO_WORK, randomSeed: (): number => 4242, ...opts });
  clocks.set(host, sched);
  const me = new ClientSession(host.connectLocal(), {
    name: opts.hostName ?? 'Ann', token: opts.hostToken ?? tok('ann'), rules: opts.rules ?? fakeRules, scheduler: sched, local: true, publicRoom: opts.publicRoom ?? false,
    ...(opts.appVersion !== undefined ? { appVersion: opts.appVersion } : {}),
  });
  me.onResult((battle, state, ticks) => host.battleRan(battle, state, ticks));
  return { host, me, runner: new BattleRunner(me, opts.rules ?? fakeRules, { scheduler: sched, frameMs: FRAME_MS, workClock: NO_WORK, desk: () => host }) };
}

export interface Lobby { host: HostSession; sched: ManualScheduler; me: ClientSession; runner: BattleRunner }

/** A new host plus the host player's own client, connected and settled. */
export async function newLobby(opts: Partial<HostOptions> & { settings?: Partial<RoomSettings> } = {}): Promise<Lobby> {
  const { settings, ...hostOpts } = opts;
  const sched = new ManualScheduler();
  const made = hostOn(sched, hostOpts);
  await settle();
  if (settings) must(await made.me.configure(settings));
  return { ...made, sched };
}

export function must(r: { ok: true } | { ok: false; error: { code: string; message: string } }): void {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
}

export const NAMES = ['Ann', 'Bea', 'Cy', 'Dee', 'Eve', 'Fay', 'Gus', 'Hal'] as const;

export interface Table extends Lobby { p: Joined[] }

/** Ann hosts, the others join in order. The match has started unless `start` is false. Planned rounds, unless the test says live. */
export async function table(players: number, settings: Partial<RoomSettings> = {}, opts: Partial<HostOptions> & { start?: boolean; join?: JoinOptions } = {}): Promise<Table> {
  const { start = true, join: joinOpts, ...hostOpts } = opts;
  const l = await newLobby({ ...hostOpts, settings: { playerCount: players, live: false, ...settings } });
  const p: Joined[] = [];
  for (const name of NAMES.slice(1, players)) { p.push(join(l.host, name, tok(name), joinOpts)); await settle(); }
  if (start) {
    for (const c of [l.me, ...p.map(j => j.client)]) must(await c.setReady(true));
    must(await l.me.start());
  }
  return { ...l, p };
}

/** Everyone in `clients` says ready with a plan of their own. */
export async function allReady(clients: readonly ClientSession[]): Promise<void> {
  for (const c of clients) must(await c.setReady(true, planOf(c.seat! + 1)));
}

/** Move the clock on until the host's room says so. */
export async function until(host: HostSession, sched: ManualScheduler, cond: (r: Room) => boolean, limitMs = 60_000): Promise<void> {
  const end = sched.t + limitMs;
  while (!cond(host.room)) {
    if (sched.t > end) throw new Error(`until: still ${host.room.phase} after ${limitMs} ms`);
    await sched.advance(100);
  }
}

/**
 * The host is gone without a word and `next` (with `runner`) takes over with its own copy of the room;
 * `others` reconnect to it. As onlineRoom.ts does it, without a network.
 */
export async function takeOver(old: HostSession, next: Joined, others: readonly Joined[], opts: Partial<HostOptions> = {}): Promise<HostSession> {
  const sched = clockOf(old);
  old.dispose();
  await settle();
  const c = next.client;
  const host = new HostSession({
    code: c.room!.code, hostName: 'x', hostToken: tok(c.room!.seats[c.seat!]!.name), rules: fakeRules, room: c.room!, hostSeat: c.seat!, scheduler: sched,
    planLeftMs: c.msLeft(c.room!.deadline), battleMs: c.room!.battle ? c.hostNow() - c.room!.battle.at : null, workClock: NO_WORK, ...opts,
  });
  clocks.set(host, sched);
  next.hosts.now = host;
  c.onResult((battle, state, ticks) => host.battleRan(battle, state, ticks));
  if (c.lastResult?.state) host.battleRan(c.lastResult.battle, c.lastResult.state, c.lastResult.ticks);
  c.reattach(host.connectLocal(), { local: true });
  for (const j of others) rejoin(host, j);
  await settle();
  return host;
}
