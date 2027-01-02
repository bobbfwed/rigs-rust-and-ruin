// The player's settings: volumes, keys, buttons of a controller, and where the buttons on the glass are. Kept on the device, and with an
// account the same on all of them (src/account). Only what the player has changed is written down, so that a better default reaches everybody else.
// No DOM.

import type { KeyStore } from '../session/store';
import type { KeyAction, PadAction, SoundGroup, TouchId } from './actions';
import { KEYS, KEYS_MOST, KEY_ACTIONS, PAD, PAD_ACTIONS, SOUNDS, SOUND_GROUPS, TOUCH, TOUCH_IDS, clashes, isPadButton, mayBind } from './actions';

export const SETTINGS_KEY = 'rrr.settings';
/** Where the volume and the switch for the rim were up to 0.2.3. They still count until they are changed here. */
const OLD_SOUND = 'rrr.sound', OLD_RIM = 'rrr.ring';

/** Each part has a time of its own in the account: what is set on the phone does not undo what was set on the PC. */
export const PARTS = ['sound', 'keys', 'pad', 'touch'] as const;
export type Part = (typeof PARTS)[number];

/**
 * Where the middle of a button is, in CSS pixels from the nearest edges of the screen: above 0 from the left and from the top, below 0 from the
 * right and from the bottom. So it stays under the thumb on a screen of another size. `s`: how large.
 */
export interface Place { x: number; y: number; s: number }

export interface Settings {
  readonly sound: Readonly<Record<SoundGroup, number>>;
  readonly keys: Readonly<Record<KeyAction, readonly string[]>>;
  readonly pad: Readonly<Record<PadAction, readonly number[]>>;
  readonly touch: { /** The aiming ring fires at its rim. */ readonly rim: boolean; /** Only those that are not where they were made. */ readonly places: Readonly<Partial<Record<TouchId, Place>>>; /** Those the player has taken off the glass. */ readonly gone: readonly TouchId[] };
}

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const FAR = 4000;

function readPlace(id: TouchId, x: unknown): Place | null {
  if (!isObj(x) || !isNumber(x.x) || !isNumber(x.y) || !isNumber(x.s) || Math.abs(x.x) > FAR || Math.abs(x.y) > FAR) return null;
  return { x: Math.round(x.x), y: Math.round(x.y), s: Math.round(Math.max(TOUCH[id].least, Math.min(TOUCH[id].most, x.s)) * 100) / 100 };
}

/** One part from outside (the store, the account), checked field by field. What this version does not know is left out. */
function read<P extends Part>(part: P, x: unknown): Obj {
  const from = isObj(x) ? x : {}, out: Obj = {};
  if (part === 'sound') { for (const g of SOUND_GROUPS) if (isNumber(from[g])) out[g] = Math.round(Math.max(0, Math.min(1, from[g])) * 100) / 100; }
  if (part === 'keys') for (const a of KEY_ACTIONS) { const v = from[a]; if (Array.isArray(v)) out[a] = [...new Set(v.filter((c): c is string => typeof c === 'string' && mayBind(c)))].slice(0, KEYS_MOST); }
  if (part === 'pad') for (const a of PAD_ACTIONS) { const v = from[a]; if (Array.isArray(v)) out[a] = [...new Set(v.filter(isPadButton))].slice(0, KEYS_MOST); }
  if (part === 'touch') {
    if (typeof from.rim === 'boolean') out.rim = from.rim;
    const places: Obj = {};
    for (const id of TOUCH_IDS) { const p = readPlace(id, isObj(from.places) ? from.places[id] : null); if (p) places[id] = p; }
    if (Object.keys(places).length > 0) out.places = places;
    const gone = from.gone, off = Array.isArray(gone) ? TOUCH_IDS.filter(id => gone.includes(id)) : [];
    if (off.length > 0) out.gone = off;
  }
  return out;
}

export class SettingsBook {
  private kept: Partial<Record<Part, Obj>> = {};
  /** What the store held when it was last read or written: another tab may have changed it. */
  private text: string | null = null;
  private made!: Settings;
  private readonly listeners = new Set<(part: Part | null) => void>();

  constructor(private readonly store: KeyStore) { this.load(); }

  get now(): Settings { return this.made; }
  /** Told after every change, with the part that the player has changed here, or null when it came from elsewhere. */
  subscribe(fn: (part: Part | null) => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }

  // ---------------------------------------------------------------- what the player sets

  setSound(group: SoundGroup, level: number): void { this.refresh(); this.put('sound', { ...this.kept.sound, [group]: level }); }

  /** A key at place `slot` (0 or 1) of an action; null takes it away. Gives back what lost that key, for the page to say. */
  setKey(action: KeyAction, slot: number, code: string | null): KeyAction[] {
    this.refresh();
    const now = this.made.keys, list = [...now[action]];
    if (code !== null && !mayBind(code)) return [];
    if (code === null) list.splice(slot, 1); else { if (slot < list.length) list[slot] = code; else list.push(code); }
    const own = [...new Set(list)].slice(0, KEYS_MOST), next: Obj = { ...this.kept.keys, [action]: own }, lost: KeyAction[] = [];
    if (code !== null) for (const other of KEY_ACTIONS) if (clashes(action, other) && now[other].includes(code)) { next[other] = now[other].filter(c => c !== code); lost.push(other); }
    // (The two that may share a key: in a mission the overcharge still needs one of its own. What was just given stays where it was given.)
    const again = (action === 'again' ? own : now.again), surge = (action === 'surge' ? own : now.surge);
    if (code !== null && (action === 'again' || action === 'surge') && surge.length > 0 && surge.every(c => again.includes(c))) {
      const other = action === 'again' ? 'surge' : 'again', taken = action === 'again' ? again : surge;
      next[other] = now[other].filter(c => !taken.includes(c)); lost.push(other);
    }
    this.put('keys', next);
    return lost;
  }

  /** The overcharge has keys, but in a mission all of them mean to try again. */
  get surgeHidden(): boolean { const { surge, again } = this.made.keys; return surge.length > 0 && surge.every(c => again.includes(c)); }

  /** The same for a button of the controller. */
  setButton(action: PadAction, slot: number, button: number | null): PadAction[] {
    this.refresh();
    const now = this.made.pad, list = [...now[action]];
    if (button !== null && !isPadButton(button)) return [];
    if (button === null) list.splice(slot, 1); else { if (slot < list.length) list[slot] = button; else list.push(button); }
    const next: Obj = { ...this.kept.pad, [action]: [...new Set(list)] }, lost: PadAction[] = [];
    if (button !== null) for (const other of PAD_ACTIONS) if (other !== action && now[other].includes(button)) { next[other] = now[other].filter(b => b !== button); lost.push(other); }
    this.put('pad', next);
    return lost;
  }

  setRim(on: boolean): void { this.refresh(); this.put('touch', { ...this.kept.touch, rim: on }); }
  setPlaces(places: Settings['touch']['places'], gone: readonly TouchId[] = this.made.touch.gone): void { this.refresh(); this.put('touch', { rim: this.made.touch.rim, places, gone }); }

  /** Back to how the game is made. (Written down as changed, so that the other devices follow.) */
  reset(part: Part): void { this.refresh(); this.put(part, part === 'touch' ? { rim: this.made.touch.rim } : part === 'sound' ? { all: SOUNDS.all.level } : {}); }
  /** Whether the player has changed anything of it. */
  changed(part: Part): boolean {
    const k = this.kept[part];
    if (!k) return false;
    if (part === 'touch') return k.places !== undefined || k.gone !== undefined;
    if (part === 'sound') return SOUND_GROUPS.some(g => this.made.sound[g] !== SOUNDS[g].level);
    const rows = part === 'keys' ? KEY_ACTIONS.map(a => [this.made.keys[a], KEYS[a].keys]) : PAD_ACTIONS.map(a => [this.made.pad[a], PAD[a].buttons]);
    return rows.some(([a, b]) => a!.join() !== b!.join());
  }

  // ---------------------------------------------------------------- for the account

  /** A part as it is kept, always written the same way; null: nothing of it was ever changed here. */
  partText(part: Part): string | null { const k = this.kept[part]; return k ? JSON.stringify(k) : null; }
  /** Parts that came from the account; null takes one off this device. */
  take(parts: Partial<Record<Part, string | null>>): void {
    for (const p of PARTS) {
      const t = parts[p];
      if (t === undefined) continue;
      if (t === null) { delete this.kept[p]; continue; }
      const read_ = readText(p, t);
      if (read_) this.kept[p] = read_;
    }
    this.write(null);
  }
  /** Another tab has written something. */
  refresh(): void { if (this.store.get(SETTINGS_KEY) !== this.text) { this.load(); this.tell(null); } }

  // ----------------------------------------------------------------

  /** (Every setter has looked before whether another tab has changed something: what it writes is made from that.) */
  private put(part: Part, value: Obj): void { this.kept[part] = read(part, value); this.write(part); }
  private write(part: Part | null): void {
    const all: Obj = {};
    for (const p of PARTS) if (this.kept[p]) all[p] = this.kept[p];
    this.text = Object.keys(all).length > 0 ? JSON.stringify(all) : null;
    if (this.text === null) this.store.remove(SETTINGS_KEY); else this.store.set(SETTINGS_KEY, this.text);
    this.make();
    this.tell(part);
  }
  private tell(part: Part | null): void { for (const fn of [...this.listeners]) fn(part); }

  private load(): void {
    this.text = this.store.get(SETTINGS_KEY);
    const all = parsed(this.text);
    this.kept = {};
    for (const p of PARTS) if (isObj(all) && isObj(all[p])) this.kept[p] = read(p, all[p]);
    this.make();
  }

  private make(): void {
    const { sound = {}, keys = {}, pad = {}, touch = {} } = this.kept;
    const old = parsed(this.store.get(OLD_SOUND)), level = isObj(old) && isNumber(old.level) ? Math.max(0, Math.min(1, old.level)) : SOUNDS.all.level;
    const rows = <K extends string, V>(list: readonly K[], from: Obj, first: (k: K) => V): Record<K, V> => Object.fromEntries(list.map(k => [k, from[k] === undefined ? first(k) : from[k]])) as Record<K, V>;
    this.made = {
      sound: rows(SOUND_GROUPS, sound, g => (g === 'all' ? level : SOUNDS[g].level)),
      keys: rows(KEY_ACTIONS, keys, a => KEYS[a].keys),
      pad: rows(PAD_ACTIONS, pad, a => PAD[a].buttons),
      touch: { rim: typeof touch.rim === 'boolean' ? touch.rim : this.store.get(OLD_RIM) !== 'off', places: (touch.places ?? {}) as Settings['touch']['places'], gone: (touch.gone ?? []) as readonly TouchId[] },
    };
  }
}

function parsed(text: string | null): unknown { try { return JSON.parse(text ?? 'null'); } catch { return null; } }
/** A part as the account has it, or null if that is no such thing. */
export function readText(part: Part, text: string): Obj | null { const x = parsed(text); return isObj(x) ? read(part, x) : null; }
/** The same, written as `partText` does; null if it is no such thing. */
export function tidyText(part: Part, text: string): string | null { const x = readText(part, text); return x && JSON.stringify(x); }
