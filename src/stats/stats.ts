// The player's statistics as they are kept: counters, added up by each device for itself. Two copies of the same data are brought together by taking
// the greater number of every counter of every device. So it does not matter who syncs when, in which order or how often, and nothing counts twice.
// Pure: no store, no clock, no DOM.

export const STATS_KEY = 'rrr.stats';

/** What is counted, in the order of the tables. All are whole numbers from 0; one that is not there is 0. */
export const FIELDS = [
  // Matches the player was in when a battle ran, and those won; of these: alone against bots, with a room code, in a public room; with live rounds; with teams.
  'played', 'won', 'solo', 'soloWon', 'code', 'codeWon', 'open', 'openWon', 'live', 'liveWon', 'team', 'teamWon',
  // Battles of matches with the own rig in them, and how many of them it came out of.
  'rounds', 'survived',
  // Missions: tries, those that were won, and the cogs they brought that the player did not have yet.
  'tries', 'missionWon', 'cogs',
  // Shots fired and those that did harm to a rig of another side; harm to Cores in hundredths of a whole Core; Cores and beams broken.
  'shots', 'hits', 'harm', 'cores', 'beams',
  // Own Cores lost, and how often the own Core was out of its cradle.
  'lost', 'out',
  // Metres moved, seconds in battles and seconds off the ground.
  'metres', 'secs', 'air',
  // The best: most Cores destroyed in one match; the longest way from the gun to a hit, in metres.
  'bestCores', 'bestShot',
  // The day on which counting began (days since 1970; the smallest counts).
  'since',
] as const;
export type Field = (typeof FIELDS)[number];
/** The counters of one device, or something to be added to them. */
export type Counters = Partial<Record<Field, number>>;
/** `devices`: the key is a random id that is used for nothing else. */
export interface StatsData { readonly devices: Readonly<Record<string, Counters>> }

/** Of these a greater one replaces the smaller one, also when counters are added up. */
const BEST: ReadonlySet<string> = new Set<Field>(['bestCores', 'bestShot']);
/** No honest counter gets there; a number beyond it is not believed. */
export const COUNT_MOST = 1e9;
/**
 * So many devices are kept (a browser whose storage was cleared is a new one). Adding old ones together would count them twice as soon as
 * a copy comes back that still has them one by one; so the ones with the least in them are dropped. All copies choose the same ones.
 */
export const DEVICES_MOST = 100;
/** More counters than that no version has. */
const FIELDS_MOST = 80;

const DEVICE = /^d[0-9a-z]{6,24}$/, FIELD = /^[a-z][A-Za-z0-9]{1,15}$/;
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isCounter = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= COUNT_MOST;
const own = (c: object, k: string): number => (Object.hasOwn(c, k) ? (c as Record<string, number>)[k]! : 0);
export const isDeviceId = (x: unknown): x is string => typeof x === 'string' && DEVICE.test(x);
export const get = (c: Counters, k: Field): number => own(c, k);

/** An id for a device that has none. `bytes`: at least 10 random ones. */
export const deviceId = (bytes: ArrayLike<number>): string => `d${Array.from(bytes, b => (b % 36).toString(36)).join('').slice(0, 20)}`;

// (In the order of the alphabet, so that the same numbers are always the same text. Zeros are left out.)
function tidy(c: Record<string, unknown>): Counters {
  const out: Record<string, number> = {};
  // A counter that only a later version knows stays, or an older one would take it off the account.
  const keys = Object.keys(c).filter(k => FIELD.test(k) && isCounter(c[k]) && c[k] > 0).sort();
  for (const k of keys.length > FIELDS_MOST ? keys.filter(q => (FIELDS as readonly string[]).includes(q)) : keys) out[k] = c[k] as number;
  return out as Counters;
}
const weight = (c: Counters): number => get(c, 'rounds') + get(c, 'tries');
function keep(devices: Record<string, Counters>): StatsData {
  const ids = Object.keys(devices).filter(id => Object.keys(devices[id]!).length > 0).sort((a, b) => weight(devices[b]!) - weight(devices[a]!) || (a < b ? -1 : 1)).slice(0, DEVICES_MOST).sort();
  return { devices: Object.fromEntries(ids.map(id => [id, devices[id]!])) };
}

export const NO_STATS: StatsData = { devices: {} };

/** From outside (the store, the account): whatever is not as it should be is left out. The same data always comes back as the same text. */
export function readStats(x: unknown): StatsData {
  const all = isObj(x) && isObj(x.devices) ? x.devices : {}, out: Record<string, Counters> = {};
  for (const [id, c] of Object.entries(all)) if (isDeviceId(id) && isObj(c)) out[id] = tidy(c);
  return keep(out);
}

/** Of two sets of counters of ONE device the later one: every counter only grows, and the first day only moves back. */
function later(a: Counters, b: Counters): Counters {
  const out: Record<string, number> = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) out[k] = k === 'since' ? firstDay(own(a, k), own(b, k)) : Math.max(own(a, k), own(b, k));
  return tidy(out);
}
const firstDay = (a: number, b: number): number => (a === 0 || b === 0 ? a + b : Math.min(a, b));

export function mergeStats(a: StatsData, b: StatsData): StatsData {
  const out: Record<string, Counters> = { ...a.devices };
  for (const [id, c] of Object.entries(b.devices)) out[id] = Object.hasOwn(out, id) ? later(out[id]!, c) : c;
  return keep(out);
}

/** Two sets of counters that have nothing to do with each other, added up. */
export function plus(a: Counters, b: Counters): Counters {
  const out: Record<string, number> = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const p = own(a, k), q = own(b, k);
    out[k] = k === 'since' ? firstDay(p, q) : Math.min(COUNT_MOST, BEST.has(k) ? Math.max(p, q) : p + q);
  }
  return tidy(out);
}

/** All devices together. */
export const totals = (d: StatsData): Counters => Object.values(d.devices).reduce<Counters>(plus, {});
export const isEmptyStats = (d: StatsData): boolean => Object.keys(d.devices).length === 0;
/** Always the same text for the same data. */
export const statsText = (d: StatsData): string => JSON.stringify(d);
