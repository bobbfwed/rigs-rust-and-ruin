// A device for the tests of accounts: what it has stored, a page that can be closed and opened again, and its own clock.

import { CAMPAIGN_KEY, Campaign, DESIGNS_KEY } from '../../campaign';
import type { Design } from '../../campaign';
import { ALL, bareRig, beam, result } from '../../campaign/__tests__/helpers';
import { ManualScheduler, settle } from '../../session/__tests__/helpers';
import type { KeyStore } from '../../session/store';
import { memoryStore, webStore } from '../../session/store';
import { PARTS, SettingsBook } from '../../settings';
import { StatsBook } from '../../stats';
import type { BuildOp, Rig } from '../../sim/types';
import { jointKey } from '../../sim/types';
import type { MemoryAccount, MemoryCloud } from '../memoryCloud';
import { memoryAccount } from '../memoryCloud';
import { AccountSync, NAME_KEY } from '../sync';
import type { Person } from '../types';

export const ANN: Person = { uid: 'ann', name: 'Ann', email: 'ann@example.com', providers: ['google'] };
export const BEN: Person = { uid: 'ben', name: 'Ben', email: 'ben@example.com', providers: ['github'] };
export const DAY = 86_400_000;

/** A store that can be full (`full`: keys that take nothing), and from which the page is gone after so many writes. */
export class TestStore implements KeyStore {
  readonly inner = memoryStore();
  full: (key: string) => boolean = () => false;
  /** Writes and removals until the page is closed. */
  left = Infinity;
  log: string[] = [];
  get(key: string): string | null { return this.inner.get(key); }
  set(key: string, value: string): boolean {
    if (this.left <= 0) return true;
    if (this.full(key)) return false;
    this.left--;
    this.log.push(key);
    return this.inner.set(key, value);
  }
  remove(key: string): void { if (this.left-- > 0) { this.log.push(`-${key}`); this.inner.remove(key); } }
}

/** Rigs and builds that are all different and can be told apart by a number. */
const at = (n: number): number => jointKey(2 + (n % 7), 2 + (Math.floor(n / 7) % 5));
export const rig = (n: number): Rig => ({ ...bareRig(0), parts: [{ at: at(n), kind: 'wheel', facing: Math.floor(n / 35), wear: 0 }] as unknown as Rig['parts'] });
export function numberOf(d: Design): number {
  const p = d.parts[0]!;
  for (let i = 0; i < 35; i++) if (at(i) === p.at) return p.facing * 35 + i;
  return -1;
}
export const build = (n: number): BuildOp[] => [beam(2, 2, 4, 5), { t: 'part', at: at(n), kind: 'wheel', facing: Math.floor(n / 35) }];
export const buildNumber = (b: readonly BuildOp[] | undefined): number => {
  const p = b?.[1];
  return p?.t === 'part' ? numberOf({ name: '', beams: [], parts: [p] }) : -1;
};
export const win = result;

export class Device {
  readonly store = new TestStore();
  readonly clock = new ManualScheduler();
  service: MemoryAccount;
  campaign!: Campaign;
  settings!: SettingsBook;
  stats!: StatsBook;
  sync!: AccountSync;
  playing: string | null = null;
  names: string[] = [];
  online = true;

  constructor(readonly cloud: MemoryCloud, public person: Person | null = null, now = 1_700_000_000_000) {
    this.clock.t = now;
    this.service = memoryAccount(cloud, person);
    this.open();
  }
  /** The page, or one more tab with the same store. */
  open(): this {
    this.campaign = new Campaign(this.store, ALL);
    this.settings = new SettingsBook(this.store);
    this.stats = new StatsBook(this.store, { now: (): number => this.clock.t });
    this.sync = new AccountSync({
      service: this.service, campaign: this.campaign, store: this.store, names: this.store, settings: this.settings, stats: this.stats, scheduler: this.clock,
      online: (): boolean => this.online, playing: (): string | null => this.playing, onName: (name): void => { this.names.push(name); },
    });
    this.campaign.subscribe(() => this.sync.changed());
    this.settings.subscribe(part => { if (part) this.sync.changed(); });
    this.sync.start();
    return this;
  }
  /** The page is closed, whatever it was doing, and opened again. */
  async restart(): Promise<void> {
    this.sync.stop();
    this.store.left = Infinity;
    const { people } = this.service.signIn, { online } = this.service.saves;
    this.service = memoryAccount(this.cloud, this.person);
    Object.assign(this.service.signIn.people, people);
    this.service.saves.online = online;
    this.open();
    await settle();
  }
  async signIn(person: Person): Promise<void> {
    this.person = person;
    this.service.signIn.people.google = person;
    await this.sync.signIn('google');
    await settle();
  }
  /** What the player does, and then a moment of rest, in which the page syncs. */
  async rest(ms = 3000): Promise<void> { await this.clock.advance(ms); }
  /** As when the page is shown again after a while. */
  async look(): Promise<void> { this.clock.t += 40_000; this.sync.shown(); await settle(); await settle(); }

  get name(): string { return this.store.get(NAME_KEY) ?? ''; }
  set name(name: string) { this.store.set(NAME_KEY, name); this.sync.changed(); }
  /** The designs by name, with their numbers. */
  get rigs(): Record<string, number> { return Object.fromEntries([...this.campaign.designs].sort((a, b) => (a.name < b.name ? -1 : 1)).map(d => [d.name, numberOf(d)])); }
  buildOf(id: string): number { return buildNumber(this.campaign.mission(id).build); }
  /** All that shall be the same everywhere. */
  get all(): string {
    const ids = Object.keys(this.campaign.progress.missions).sort();
    return JSON.stringify([this.name, this.rigs, ids.map(id => { const m = this.campaign.mission(id); return [id, m.cogs, m.best ?? 0, m.least ?? 0, m.tries, m.fails, this.buildOf(id)]; }), PARTS.map(p => this.settings.partText(p)), this.stats.text()]);
  }
}

/** One browser with several tabs over a real `webStore`: a storage of limited size, storage events, the lock, and a network that takes its time. */
export class Browser {
  readonly data = new Map<string, string>();
  /** Characters of all values together. */
  quota = 5_000_000;
  readonly clock = new ManualScheduler();
  tabs: Tab[] = [];
  /** Storage events so far. */
  events = 0;
  private turn: Promise<unknown> = Promise.resolve();

  constructor(readonly cloud: MemoryCloud, readonly latency = 300) { this.clock.t = 1_700_000_000_000; }

  open(person: Person | null): Tab {
    const tab = new Tab(this, person);
    this.tabs.push(tab);
    return tab;
  }
  close(tab: Tab): void { tab.sync.stop(); this.tabs = this.tabs.filter(t => t !== tab); }
  get size(): number { return [...this.data.values()].reduce((n, x) => n + x.length, 0); }
  get asked(): number { return this.tabs.reduce((n, t) => n + t.service.saves.asked, 0); }
  async run(ms: number): Promise<void> { for (let t = 0; t < ms; t += 100) { await this.clock.advance(100); await settle(); } }

  storageFor(tab: Tab): Storage {
    const fire = (key: string): void => {
      for (const t of this.tabs) {
        if (t !== tab) this.clock.setTimeout(() => { if (this.tabs.includes(t)) { this.events++; t.hear(key); } }, 5);
      }
    };
    return {
      getItem: (k: string): string | null => this.data.get(k) ?? null,
      setItem: (k: string, v: string): void => {
        if (this.size - (this.data.get(k)?.length ?? 0) + v.length > this.quota) throw new Error('QuotaExceededError');
        if (this.data.get(k) === v) return;
        this.data.set(k, v);
        fire(k);
      },
      removeItem: (k: string): void => { if (this.data.delete(k)) fire(k); },
    } as unknown as Storage;
  }
  readonly lock = <T>(run: () => Promise<T>): Promise<T> => {
    const done = this.turn.then(run);
    this.turn = done.catch(() => undefined);
    return done;
  };
}
export class Tab {
  readonly store: KeyStore;
  readonly service: MemoryAccount;
  readonly campaign: Campaign;
  readonly settings: SettingsBook;
  readonly stats: StatsBook;
  readonly sync: AccountSync;
  constructor(browser: Browser, person: Person | null) {
    const raw = browser.storageFor(this);
    this.store = webStore(() => raw);
    this.service = memoryAccount(browser.cloud, person);
    if (person) this.service.signIn.people.google = person;
    const { saves } = this.service, update = saves.update.bind(saves);
    saves.update = async (uid, change): Promise<void> => { await new Promise<void>(r => { browser.clock.setTimeout(r, browser.latency); }); await update(uid, change); };
    this.campaign = new Campaign(this.store, ALL);
    this.settings = new SettingsBook(this.store);
    this.stats = new StatsBook(this.store, { now: (): number => browser.clock.t });
    this.sync = new AccountSync({ service: this.service, campaign: this.campaign, store: this.store, names: this.store, settings: this.settings, stats: this.stats, scheduler: browser.clock, lock: browser.lock });
    this.campaign.subscribe(() => this.sync.changed());
    this.settings.subscribe(part => { if (part) this.sync.changed(); });
    this.sync.start();
  }
  hear(key: string): void {
    if (key === CAMPAIGN_KEY || key === DESIGNS_KEY) this.campaign.refresh();
    this.settings.refresh();
    this.stats.refresh();
    this.sync.storageChanged();
  }
  get rigs(): string[] { return this.campaign.designs.map(d => d.name).sort(); }
}
