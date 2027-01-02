// One record for each visit, for the maker of the game: on what the game runs, how long and what was played, where people stop, and how well it runs
// (docs/statistics.md says what each field means, and public/privacy.html says it to the players). There is no name, no account, and no id in it. How often a
// device has been here is worked out on the device, and only a coarse step of it is told. No DOM.
//
// A visit begins with the first tap or key and is over after half an hour without one. Nobody knows when a page is seen for the last time: a phone may drop it
// any time after it was hidden, without a word. So the record goes out as soon as the page is hidden (on a computer, where people change tabs all the time, a few minutes
// later, or when the page is closed). Who comes back within the half hour goes on with the same visit, and what happens then is another record that says how many
// minutes of it were told before (`had`, `more`): so lengths and numbers of visits can be counted right, without an id.

import type { KeyStore } from '../session/store';
import type { Scheduler } from '../session/scheduler';
import { DAYS_OFF_KEY, dayOf } from './days';
import type { DeviceFacts } from './device';
import { plainError } from './device';
import { FrameTimes } from './frames';
import type { Answer } from './slots';
import { Outbox, plainJson } from './slots';

export const VISIT_KEY = 'rrr.visit', VISITS_KEY = 'rrr.visits', VISIT_WAIT_KEY = 'rrr.visit.wait';
/** Characters of one record (the same in firestore.rules). */
export const VISIT_MOST = 1800;

/** Everything there is in a record: a number up to so much, or a text up to so many characters. What is 0 or empty is left out. */
export const VISIT_NUMBERS = {
  hour: 23, ratio: 9, mem: 64, cores: 32, inst: 1, saves: 1, calm: 1, art: 2, acc: 1, more: 1, had: 1440, min: 1440, build: 1440, battle: 1440, menu: 1440,
  solo: 99, soloEnd: 99, soloLeft: 99, code: 99, codeEnd: 99, codeLeft: 99, open: 99, openEnd: 99, openLeft: 99, rounds: 999,
  tries: 999, won: 999, unwon: 99, cogs: 400, ms: 256, slow: 256, stalls: 999, errs: 999, like: 3,
} as const;
export const VISIT_TEXTS = {
  app: 24, kind: 8, model: 40, sys: 24, web: 24, view: 11, lang: 3, by: 24, from: 60, age: 5, been: 5, gap: 5, set: 40, map: 700, last: 20, err: 120, fail: 60,
} as const;
export type VisitNumber = keyof typeof VISIT_NUMBERS;
export type VisitText = keyof typeof VISIT_TEXTS;
export type VisitRecord = Partial<Record<VisitNumber, number> & Record<VisitText, string>>;

/** Only what belongs into a record, within its limits. Used before it is sent, and again by whoever reads it: anybody can write there. */
export function tidyVisit(x: unknown): VisitRecord {
  const from = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>, out: Record<string, number | string> = {};
  for (const [k, most] of Object.entries(VISIT_TEXTS)) { const v = from[k]; if (typeof v === 'string' && v !== '') out[k] = v.slice(0, most); }
  for (const [k, most] of Object.entries(VISIT_NUMBERS)) { const v = from[k]; if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = Math.min(most, v); }
  return out as VisitRecord;
}

// ---------------------------------------------------------------- steps

const daysBetween = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
/** How long ago, in steps: 'first' (this is the first visit), up to a day, 2 to 6 days, 1 to 4 weeks, longer. */
export const ageStep = (days: number): string => (days <= 1 ? '1d' : days < 7 ? '2-6d' : days < 29 ? '1-4w' : '4w+');
export const beenStep = (n: number): string => (n <= 1 ? '1' : n <= 3 ? '2-3' : n <= 10 ? '4-10' : n <= 30 ? '11-30' : '31+');
export const AGE_STEPS = ['first', '1d', '2-6d', '1-4w', '4w+'] as const, BEEN_STEPS = ['1', '2-3', '4-10', '11-30', '31+'] as const;

// ---------------------------------------------------------------- the missions of a visit

/** Tries, wins, and cogs that the player did not have yet. `before`: won in an earlier visit already. */
export interface MissionRow { id: string; tries: number; won: number; cogs: number; before: boolean }
/** Like `s1m03:4/1/2 s1m04:2/0/0`, with a + behind missions that had been won before. Those that do not fit are left out from the front: the last ones say where somebody is. */
export function missionsText(rows: readonly MissionRow[], most: number = VISIT_TEXTS.map): string {
  const all = rows.map(r => `${r.id}:${Math.min(99, r.tries)}/${Math.min(99, r.won)}/${Math.min(4, r.cogs)}${r.before ? '+' : ''}`);
  while (all.join(' ').length > most) all.shift();
  return all.join(' ');
}
export function readMissions(text: string | undefined): MissionRow[] {
  return (text ?? '').split(' ').flatMap((t) => { const m = /^(s\d{1,2}[a-z0-9-]{1,16}):(\d{1,2})\/(\d{1,2})\/([0-4])(\+?)$/.exec(t); return m ? [{ id: m[1]!, tries: Number(m[2]), won: Number(m[3]), cogs: Number(m[4]), before: m[5] === '+' }] : []; });
}

// ---------------------------------------------------------------- the visit that is open

export type Where = 'build' | 'battle' | 'menu';
export type Hand = 'mouse' | 'touch' | 'keys' | 'pad';
export type MatchKind = 'solo' | 'code' | 'open';
type Counted = 'rounds' | 'tries' | 'won' | 'cogs' | 'errs' | `${MatchKind}` | `${MatchKind}End` | `${MatchKind}Left`;

/** What has happened since the last record of this visit. */
interface Part { used: boolean; secs: Record<Where, number>; n: Partial<Record<Counted, number>>; map: MissionRow[]; last: string; by: Hand[]; fail: string[]; err: string; speed: { ms: number; slow: number; stalls: number } | null; like: number }
interface Open {
  app: string; day: string; hour: number; from: string;
  steps: { age: string; been: string; gap: string };
  /** The last tap or key, and the last record. */
  seen: number; told: number; records: number; had: number;
  /** The match that is being played, by its seed: never told to anybody. */
  match: { seed: number; kind: MatchKind; over: boolean } | null;
  part: Part;
}
/** What the device remembers of all visits. `asked`: whether the game is liked. */
interface Device { first: string; last: string; n: number; secs: number; done: number; asked: boolean }
const NEW_DEVICE: Device = { first: '', last: '', n: 0, secs: 0, done: 0, asked: false };
const emptyPart = (): Part => ({ used: false, secs: { build: 0, battle: 0, menu: 0 }, n: {}, map: [], last: '', by: [], fail: [], err: '', speed: null, like: 0 });

const MINUTE = 60_000;
/** Without a tap or a key for so long the visit is over; and after the shorter time nobody is counted as playing any more (watching a battle is). */
export const VISIT_OVER_MS = 30 * MINUTE, IDLE_MS = 5 * MINUTE;
/** On a computer the page is hidden for so long before the record goes. */
export const HIDDEN_MS = 5 * MINUTE;
/** Two records of one visit are this far apart at least, and there are no more than so many of them. */
export const PART_GAP_MS = 5 * MINUTE;
const PARTS_MOST = 8, TICK_MS = 30_000;
/** So long after the beginning of its day a record is thrown away: the rules take it no more (78 hours). */
const TOO_LATE_MS = 77 * 60 * MINUTE;
/** Only after real play the player is asked whether the game is any good. */
export const ASK_SECS = 30 * 60, ASK_DONE = 3;

/** What waits to be sent. */
export interface Going { day: string; data: string }

export interface VisitDeps {
  store: KeyStore; sched: Scheduler; app: string;
  device(): DeviceFacts;
  /** Which parts of the settings are not as the game was made, and whether somebody is signed in: asked when a record is made. */
  settings(): readonly string[]; signedIn(): boolean;
  /** How the player came: 'direct', 'invite', or the host name of another site. */
  from: string;
  /** The first day on which this device counted anything for its own statistics, if there is one. */
  since?(): string | null;
  /** The hour on the clock of the device. */
  hour?(ms: number): number;
  send(going: Going): Promise<Answer>;
  /** Only one page of a browser counts at a time: runs `got` once this is the one, until the function it gives back is called. Left out: there is only one. */
  turn?(got: () => void): () => void;
}

export class VisitCounter {
  /** How evenly the pictures of battles come; fed by the page. */
  readonly frames = new FrameTimes();
  private v: Open | null = null;
  private dev: Device = NEW_DEVICE;
  /** This page is seen, and the one that counts. */
  private active = false;
  private shown = false;
  private release: (() => void) | null = null;
  private timer: unknown = null;
  private where: Where = 'menu';
  private since = 0;
  /** What was done before it was this page's turn. */
  private early: Hand | null = null;
  private readonly out: Outbox<Going>;

  constructor(private readonly d: VisitDeps) {
    this.out = new Outbox<Going>({
      store: d.store, sched: d.sched, key: VISIT_WAIT_KEY, most: 4, keepMs: 3 * 86_400_000, on: (): boolean => this.on,
      send: async (g): Promise<Answer> => (d.sched.now() - Date.parse(g.day) > TOO_LATE_MS ? 'ok' : d.send(g)),
      ok: (x): x is Going => typeof (x as Going | null)?.day === 'string' && typeof (x as Going).data === 'string' && (x as Going).data.length <= VISIT_MOST,
    });
  }

  get on(): boolean { return this.d.store.get(DAYS_OFF_KEY) !== 'yes'; }
  /** The switch has been turned (days.ts keeps it). Off: nothing stays here but that the question was put. */
  switched(): void {
    if (this.on) { if (this.shown && !this.active) this.take(); return; }
    this.v = null;
    this.dev = { ...NEW_DEVICE, asked: this.readDevice().asked };
    this.saveDevice();
    this.d.store.remove(VISIT_KEY);
    this.out.clear();
  }

  // ---------------------------------------------------------------- the page

  /** The page can be seen. */
  show(): void {
    if (this.shown) return;
    this.shown = true;
    this.stop();
    this.out.plan();
    if (!this.d.turn) { this.take(); return; }
    this.release = this.d.turn(() => { if (this.shown) this.take(); });
  }
  /** It cannot be seen any more, and perhaps never again. */
  hide(): void {
    if (!this.shown) return;
    this.shown = false;
    const was = this.active;
    if (was) {
      this.settle();
      this.active = false;
      this.stop();
      if (this.d.device().kind !== 'computer') this.tell(); else this.save();
      this.timer = this.d.sched.setTimeout(() => { this.timer = null; this.late(); }, HIDDEN_MS);
    }
    this.release?.();
    this.release = null;
  }
  /** It is being closed, or another page opens in its place. */
  leave(): void { this.hide(); this.late(); this.stop(); }

  /** Still hidden. The visit goes out, if no other page has gone on with it meanwhile. */
  private late(): void {
    if (this.shown || !this.on || !this.v || this.d.store.get(VISIT_KEY) !== this.saved) return;
    this.tell();
  }

  private take(): void {
    if (this.active || !this.on) return;
    this.active = true;
    this.dev = this.readDevice();
    this.v = this.readOpen();
    const now = this.d.sched.now(), v = this.v;
    // What the last page could not tell any more. (And a new version of the game begins a record of its own.)
    if (v && (now - v.seen > VISIT_OVER_MS || v.seen > now)) { this.tell(true); this.v = null; } else if (v && v.app !== this.d.app) { this.tell(true); v.app = this.d.app; }
    this.since = now;
    if (this.early) { const by = this.early; this.early = null; this.use(by); }
    this.tick();
  }

  private tick(): void {
    this.stop();
    this.timer = this.d.sched.setTimeout(() => {
      this.timer = null;
      if (!this.active) return;
      this.settle();
      if (this.v && this.d.sched.now() - this.v.seen > VISIT_OVER_MS) { this.tell(true); this.v = null; this.d.store.remove(VISIT_KEY); } else this.save();
      this.tick();
    }, TICK_MS);
  }
  private stop(): void { this.d.sched.clearTimeout(this.timer); this.timer = null; }

  // ---------------------------------------------------------------- what the player does

  /** A tap, a key, a button. */
  use(by: Hand): void {
    if (!this.on) return;
    if (!this.active) { this.early = by; return; }
    const now = this.d.sched.now();
    if (this.v && now - this.v.seen > VISIT_OVER_MS) { this.settle(); this.tell(true); this.v = null; }
    if (!this.v) this.begin(now);
    // (Before `seen` moves on: most of the time in between nobody was there.)
    else if (now - this.v.seen > IDLE_MS) this.settle();
    const { part } = this.v!;
    this.v!.seen = now;
    part.used = true;
    if (!part.by.includes(by)) part.by.push(by);
  }
  /** What is on the screen now. */
  at(where: Where): void { if (where === this.where) return; this.settle(); this.where = where; }
  private add(k: Counted, n = 1): void { const part = this.v?.part; if (part && n > 0) part.n[k] = (part.n[k] ?? 0) + n; }

  /** A match is on the screen. `round`: one against bots can be an old one that goes on, and is not begun then. */
  match(seed: number, kind: MatchKind, round: number, over: boolean): void {
    const { v } = this;
    if (!v) return;
    if (v.match?.seed !== seed) { this.noMatch(); v.match = { seed, kind, over: false }; if (kind !== 'solo' || round === 1) this.add(kind); }
    const m = v.match!;
    if (over && !m.over) { m.over = true; this.add(`${m.kind}End`); this.dev.done++; }
  }
  /** None any more. (While the page is open: a match that the page is closed on may go on later.) */
  noMatch(): void { const m = this.v?.match; if (!m) return; if (!m.over) this.add(`${m.kind}Left`); this.v!.match = null; }
  round(): void { this.add('rounds'); }

  /** This mission is being played. */
  mission(id: string, before: boolean): void { const r = this.row(id, before); if (r) this.v!.part.last = id; }
  tried(id: string, won: boolean, cogs: number): void {
    const r = this.row(id, false);
    if (!r) return;
    r.tries++; r.cogs += cogs; if (won) { r.won++; this.dev.done++; }
    this.add('tries'); this.add('cogs', cogs); if (won) this.add('won');
  }
  private row(id: string, before: boolean): MissionRow | null {
    const part = this.v?.part;
    if (!part) return null;
    const old = part.map.find(r => r.id === id);
    if (old) return old;
    const r: MissionRow = { id, tries: 0, won: 0, cogs: 0, before };
    part.map.push(r);
    return r;
  }

  /** The program has made a mistake. Only the first one is told in words. */
  error(text: string): void { if (!this.v) return; this.add('errs'); this.v.part.err ||= plainError(text, VISIT_TEXTS.err); }
  /** A room could not be reached, and why. */
  failed(why: string): void { const f = this.v?.part.fail; if (f && !f.includes(why)) f.push(why); }

  // ---------------------------------------------------------------- "Do you like the game?"

  /** Whether it is time for the question. */
  get asks(): boolean { return this.active && this.on && this.v !== null && !this.dev.asked && this.dev.secs >= ASK_SECS && this.dev.done >= ASK_DONE; }
  /** 3 good, 2 so-so, 1 not really, 0 no answer. It is never put again. */
  liked(n: 0 | 1 | 2 | 3): void { this.dev.asked = true; this.saveDevice(); if (this.v && n > 0) { this.v.part.like = n; this.v.part.used = true; this.save(); } }

  /** How it ran so far, for a report of a problem. */
  get speed(): Part['speed'] { return this.frames.read() ?? this.v?.part.speed ?? null; }

  // ----------------------------------------------------------------

  private begin(now: number): void {
    const day = dayOf(now), { dev } = this, since = this.d.since?.() ?? null;
    const first = dev.first || (since !== null && since < day ? since : day), gap = dev.last ? daysBetween(dev.last, day) : -1;
    this.dev = { ...dev, first, last: day, n: dev.n + 1 };
    this.saveDevice();
    this.v = {
      app: this.d.app, day, hour: (this.d.hour ?? ((ms): number => new Date(ms).getHours()))(now), from: this.d.from,
      steps: { age: dev.n === 0 && first === day ? 'first' : ageStep(daysBetween(first, day)), been: beenStep(dev.n + 1), gap: gap < 0 ? '' : ageStep(gap) },
      seen: now, told: 0, records: 0, had: 0, match: null, part: emptyPart(),
    };
    this.frames.clear();
    this.since = now;
  }

  /** Puts the time since the last look where it belongs. */
  private settle(): void {
    const now = this.d.sched.now(), { v } = this, from = this.since;
    this.since = now;
    if (!v || !this.active) return;
    // (A battle is watched, also without touching anything, but nobody watches for half an hour.)
    const until = Math.min(now, v.seen + (this.where === 'battle' ? VISIT_OVER_MS : IDLE_MS)), secs = Math.max(0, until - from) / 1000;
    v.part.secs[this.where] += secs;
    this.dev.secs += secs;
  }

  /** Makes a record of what has happened since the last one, and sends it. `over`: the visit has ended, so it cannot wait for more. */
  private tell(over = false): void {
    const { v } = this, now = this.d.sched.now();
    if (!v) return;
    if (!v.part.used || v.records >= PARTS_MOST || (!over && v.records > 0 && now - v.told < PART_GAP_MS)) { this.save(); return; }
    const data = this.record(v), min = Math.round(total(v.part) / 60);
    v.had += min; v.told = now; v.records++; v.part = emptyPart();
    this.frames.clear();
    this.save();
    void this.out.put({ day: v.day, data });
  }

  private record(v: Open): string {
    const p = v.part, f = this.d.device(), speed = this.frames.read() ?? p.speed, mins = (s: number): number => Math.round(s / 60), more = v.records > 0;
    const r: VisitRecord = {
      app: v.app, hour: v.hour, kind: f.kind, model: f.model, sys: f.sys, web: f.web, view: f.view, lang: f.lang, ratio: f.ratio, mem: f.mem, cores: f.cores, inst: f.installed ? 1 : 0, saves: f.saves ? 1 : 0, calm: f.calm ? 1 : 0, art: f.art,
      by: p.by.join('+'), set: this.d.settings().join('+'), acc: this.d.signedIn() ? 1 : 0,
      min: mins(total(p)), build: mins(p.secs.build), battle: mins(p.secs.battle), menu: mins(p.secs.menu), ...p.n,
      unwon: p.map.filter(m => m.won === 0 && !m.before).length, map: missionsText(p.map), last: p.last,
      ...(speed ? { ms: speed.ms, slow: speed.slow, stalls: speed.stalls } : {}), err: p.err, fail: p.fail.join('+'), like: p.like,
      // (How somebody came, and whether they have been here before, was told with the first record of the visit.)
      ...(more ? { more: 1, had: v.had } : { from: v.from, ...v.steps }),
    };
    let tidy = tidyVisit(r), text = plainJson(tidy);
    // (Cannot happen with texts of this game; an odd error text could do it.)
    if (text.length > VISIT_MOST) { tidy = { ...tidy, err: '', map: missionsText(p.map, 300) }; text = plainJson(tidyVisit(tidy)); }
    return text;
  }

  /** What the store held when this page wrote it last: if it is something else now, another page has gone on with the visit. */
  private saved: string | null = null;
  private save(): void {
    const { v } = this;
    if (!v || !this.on) return;
    v.part.speed = this.frames.read() ?? v.part.speed;
    this.saved = JSON.stringify(v);
    if (!this.d.store.set(VISIT_KEY, this.saved)) this.saved = this.d.store.get(VISIT_KEY);
    this.saveDevice();
  }
  private saveDevice(): void { this.d.store.set(VISITS_KEY, JSON.stringify({ ...this.dev, secs: Math.round(this.dev.secs) })); }
  private readDevice(): Device {
    const x = parsed(this.d.store.get(VISITS_KEY)) as Partial<Device> | null, n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0), day = (v: unknown): string => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? v : '');
    return { first: day(x?.first), last: day(x?.last), n: n(x?.n), secs: n(x?.secs), done: n(x?.done), asked: x?.asked === true };
  }
  /** (Written by this game and nobody else; what is broken or of another shape is thrown away.) */
  private readOpen(): Open | null {
    const v = parsed(this.d.store.get(VISIT_KEY)) as Open | null, p = v?.part;
    return v && p && typeof v.seen === 'number' && typeof v.day === 'string' && typeof p.secs?.battle === 'number' && typeof p.n === 'object' && Array.isArray(p.map) && Array.isArray(p.by) && Array.isArray(p.fail) && typeof v.steps === 'object' ? v : null;
  }
}

const total = (p: Part): number => p.secs.build + p.secs.battle + p.secs.menu;
function parsed(text: string | null): unknown { try { return JSON.parse(text ?? 'null'); } catch { return null; } }
