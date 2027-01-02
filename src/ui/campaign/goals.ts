// What a mission asks for, as signs with numbers: the goal and the three challenges, how they stand at this moment, and a few
// words for each (for screen readers, and for whoever taps the sign). No DOM: goalBar.ts draws them.

import { TICK_RATE } from '../../sim/types';
import type { PartId } from '../../sim/types';
import { hasTwin, isSecond } from '../../render/metals';
import type { MissionRun } from '../../sim/mission';
import type { Challenge, MissionDef } from '../../sim/missions/types';
import { PART_NAME } from '../game/timelineMath';
import { listNames } from '../../app/lobby';

export type Sign = 'flag' | 'target' | 'shield' | 'heart' | 'mate' | 'clock' | 'coin' | 'cog' | 'lamp' | 'cog2' | 'lamp2' | 'glass' | 'wrench' | PartId;
export interface Item { sign: Sign; text: string }
export interface Pill {
  id: 'goal' | 'c1' | 'c2' | 'c3';
  items: Item[];
  /** `met`: as things stand it is done. `missed`: not any more in this try (or not with this rig). */
  state: 'open' | 'met' | 'missed';
  /** Its cog is the player's already. */
  earned: boolean;
  /** There are two challenges of this kind: the sign has the colour of its things. */
  twin?: true;
  words: string;
}

/** Whether nothing at all is for sale in a mission. */
export const noShop = (def: MissionDef): boolean => def.mats.length + def.parts.length === 0 && !def.gears && !def.tunes;

/** What is known of a try: before it only what the rig has cost. */
export interface Standing {
  spent: number;
  tick: number;
  run: MissionRun | null;
  /** The Core is out of its cradle. */
  loose: boolean;
}
/** Before the battle. */
export const building = (spent: number): Standing => ({ spent, tick: 0, run: null, loose: false });

/** "0:25": seconds begun count, so that 0:00 is really the end. */
export function clock(ticks: number): string {
  const s = Math.ceil(Math.max(0, ticks) / TICK_RATE - 1e-6);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
/** "12.4 s", or "1:05.0". */
export function exact(ticks: number): string {
  const t = Math.ceil((Math.max(0, ticks) / TICK_RATE) * 10 - 1e-6) / 10;
  return t < 60 ? `${t.toFixed(1)} s` : `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
}
const some = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/** The goal in a few words. */
export function goalWords(def: MissionDef): string {
  const g = def.goal, wards = def.foes.filter(f => f.ward).map(f => f.name);
  const keep = wards.length ? ` Do not lose ${listNames(wards, 'or')}.` : '';
  if (g.t === 'survive') return `Hold out for ${clock(g.secs * TICK_RATE)}.${keep}`;
  if (g.t === 'destroy') {
    const foes = def.foes.filter(f => !f.friend && !f.extra).length, lamps = g.lamps?.length ?? 0;
    return `${[...(foes ? [`Destroy ${foes === 1 ? 'the other Core' : `${foes} Cores`}`] : []), ...(lamps ? [`${foes ? 'shoot' : 'Shoot'} ${some(lamps, 'lamp')}`] : [])].join(' and ')}.${keep}`;
  }
  if (g.t === 'escort') return `See ${listNames(wards)} safely to the flag.`;
  const name = g.bring ? PART_NAME[g.bring.part].toLowerCase() : '';
  return `Get ${g.loose ? 'the Core' : 'the rig'} to the flag${g.bring ? `, with ${some(g.bring.n, name)} still on it` : ''}.${keep}`;
}

/** In a few words. Where two challenges are of the same kind, with what tells their things apart. */
export function challengeWords(def: Pick<MissionDef, 'cogs'>, n: 0 | 1 | 2): string {
  const c: Challenge = def.cogs[n], twin = hasTwin(def, n), second = isSecond(def, n), metal = twin ? (second ? 'copper ' : 'brass ') : '', shape = twin ? (second ? 'square ' : 'round ') : '';
  switch (c.t) {
    case 'time': return `Win within ${clock(c.secs * TICK_RATE)}.`;
    case 'money': return `Win with a rig for ${c.most} or less.`;
    case 'fetch': return `Pick up ${some(c.ids.length, `${metal}cog`)} and win.`;
    case 'shoot': return `Shoot ${some(c.ids.length, `${shape}lamp`)} and win.`;
    case 'whole': return 'Win without losing a beam or a part.';
    case 'spare': return `Win without breaking ${c.ids.length === 1 ? 'the glass lamp' : `any of the ${c.ids.length} glass lamps`}.`;
  }
}

/** The sign of a challenge and its number, by itself. */
export function challengeItem(def: Pick<MissionDef, 'cogs'>, n: 0 | 1 | 2): Item {
  const c: Challenge = def.cogs[n], second = isSecond(def, n);
  switch (c.t) {
    case 'time': return { sign: 'clock', text: clock(c.secs * TICK_RATE) };
    case 'money': return { sign: 'coin', text: String(c.most) };
    case 'fetch': return { sign: second ? 'cog2' : 'cog', text: String(c.ids.length) };
    case 'shoot': return { sign: second ? 'lamp2' : 'lamp', text: String(c.ids.length) };
    case 'whole': return { sign: 'wrench', text: '' };
    case 'spare': return { sign: 'glass', text: String(c.ids.length) };
  }
}

export function goalPill(def: MissionDef, s: Standing, earned: boolean): Pill {
  const g = def.goal, r = s.run, items: Item[] = [];
  let state: Pill['state'] = r && r.endAt >= 0 ? (r.won ? 'met' : 'missed') : 'open';
  if (g.t === 'reach') {
    items.push({ sign: 'flag', text: '' });
    if (g.bring) items.push({ sign: g.bring.part, text: r ? `${r.cargo}/${g.bring.n}` : String(g.bring.n) });
    if (s.loose && !g.loose && state === 'open') state = 'missed';
  } else if (g.t === 'escort') items.push({ sign: 'flag', text: '' }, { sign: 'mate', text: '' });
  else if (g.t === 'survive') items.push({ sign: 'shield', text: clock(g.secs * TICK_RATE - (r ? (r.endAt >= 0 ? r.endAt : s.tick) : 0)) });
  else {
    const foes = r ? r.foesLeft : def.foes.filter(f => !f.friend && !f.extra).length, lamps = r ? r.lampsLeft : g.lamps?.length ?? 0;
    if (def.foes.some(f => !f.friend && !f.extra)) items.push({ sign: 'target', text: String(foes) });
    if (g.lamps?.length) items.push({ sign: 'lamp', text: String(lamps) });
  }
  if (g.t !== 'escort' && def.foes.some(f => f.ward)) items.push({ sign: 'heart', text: '' });
  return { id: 'goal', items, state, earned, words: goalWords(def) };
}

export function challengePill(def: MissionDef, n: 0 | 1 | 2, s: Standing, earned: boolean): Pill {
  const c = def.cogs[n], r = s.run, pill = (text: string, state: Pill['state']): Pill => ({ id: (['c1', 'c2', 'c3'] as const)[n], items: [{ sign: challengeItem(def, n).sign, text }], state, earned, ...(hasTwin(def, n) ? { twin: true as const } : {}), words: challengeWords(def, n) });
  switch (c.t) {
    case 'time': {
      const limit = c.secs * TICK_RATE, at = r && r.endAt >= 0 ? r.endAt : s.tick;
      return pill(clock(limit - at), at > limit ? 'missed' : r?.won ? 'met' : 'open');
    }
    case 'money': return pill(c.most === 0 ? String(s.spent) : `${s.spent}/${c.most}`, s.spent > c.most ? 'missed' : 'open');
    case 'whole': return pill(r && r.lost > 0 ? `-${r.lost}` : '', r && r.lost > 0 ? 'missed' : r?.won ? 'met' : 'open');
    case 'spare': {
      const whole = r ? c.ids.filter(id => !r.things.some(t => t.def.id === id && t.goneAt >= 0)).length : c.ids.length;
      return pill(`${whole}/${c.ids.length}`, whole < c.ids.length ? 'missed' : r?.won ? 'met' : 'open');
    }
    default: {
      const got = r ? c.ids.filter(id => r.things.some(t => t.def.id === id && t.goneAt >= 0)).length : 0;
      return pill(`${got}/${c.ids.length}`, got === c.ids.length ? 'met' : 'open');
    }
  }
}

/** The goal first, then the challenges. `cogs`: a bit for each cog the player has. */
export function pillsOf(def: MissionDef, s: Standing, cogs: number): Pill[] {
  return [goalPill(def, s, (cogs & 1) !== 0), ...([0, 1, 2] as const).map(n => challengePill(def, n, s, (cogs & (2 << n)) !== 0))];
}

/** From how high to how low something is to be seen in a mission: the rig, what it is after and what lies about. For the look at the whole map. */
export function heightsOf(def: MissionDef): { y0: number; y1: number } {
  const b = aimOfMission(def), y = [def.start.y, ...def.things.map(t => t.y), ...(b ? [b.y0, b.y1] : [])];
  return { y0: Math.min(...y) - 130, y1: Math.max(...y) + 110 };
}

/** What a player should see at the first look: a box around it. Null: nothing that lies elsewhere. */
export function aimOfMission(def: MissionDef): { x0: number; y0: number; x1: number; y1: number } | null {
  const g = def.goal;
  if (g.t === 'reach' || g.t === 'escort') return { x0: g.zone.x, y0: g.zone.y, x1: g.zone.x + g.zone.w, y1: g.zone.y + g.zone.h };
  const spots = [
    // (In the dark nobody is told where they are.)
    ...(def.dark ? [] : def.foes).filter(f => !f.friend && !(g.t === 'destroy' && f.extra)).map(f => [f.x, f.y] as const),
    ...(g.t === 'destroy' ? def.things.filter(t => g.lamps?.includes(t.id)).map(t => [t.x, t.y] as const) : []),
  ];
  if (!spots.length) return null;
  const x = spots.map(p => p[0]), y = spots.map(p => p[1]);
  return { x0: Math.min(...x) - 90, y0: Math.min(...y) - 90, x1: Math.max(...x) + 90, y1: Math.max(...y) + 90 };
}
