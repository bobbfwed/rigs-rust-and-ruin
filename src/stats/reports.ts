// A report of a problem: what a player writes, what goes along with it, and how it gets to the maker of the game (docs/statistics.md). Nothing in it says who
// wrote it: no name, no account, no room code, nothing of the chat. Sent only when the player presses Send. No DOM.

import type { KeyStore } from '../session/store';
import type { Scheduler } from '../session/scheduler';
import type { DeviceFacts } from './device';
import type { Answer } from './slots';
import { Outbox, plainJson } from './slots';

export const REPORTS_KEY = 'rrr.reports';
/** The same limits as in firestore.rules, in characters. */
export const REPORT_MOST = 16_000, PICTURE_MOST = 160_000;
export const WORDS_LEAST = 10, WORDS_MOST = 1000;
/** A rig in text longer than that is left out. */
export const RIG_MOST = 4000;

export const REPORT_KINDS = { broken: 'Stuck or broken', looks: 'Looks wrong', slow: 'Too slow', connect: 'Cannot connect', idea: 'An idea', other: 'Something else' } as const;
export type ReportKind = keyof typeof REPORT_KINDS;

/** Where the player was. */
export interface Scene {
  /** 'menu', 'campaign', 'public' (the list), 'lobby', 'game'. */
  screen: string;
  /** What is being played: '' for nothing. */
  game: '' | 'mission' | 'solo' | 'code' | 'open';
  phase: string; round: number; players: number; bots: number; host: boolean; live: boolean; teams: boolean;
  mission: string; map: string; gravity: string;
  /** With the seed the same battlefield can be made again. 0: none. */
  seed: number;
  /** The build steps, or the plan, as text; '' if there is none or it is too long. */
  rig: string;
  /** How the connection was, if not well, and why a room could not be reached the last time. ('' for nothing.) */
  link: string; fail: string;
}
export interface Report extends Scene {
  kind: ReportKind; text: string;
  app: string;
  /** To the minute, by the clock of the world. */
  at: string;
  device: DeviceFacts;
  /** Milliseconds between two pictures in battles: the usual, and the slow ones; 0 if not known. */
  ms: number; slow: number;
  /** The last mistakes of the program. */
  errors: string[];
}
/** As it goes out, and as it waits on the device. */
export interface Parcel { data: string; pic: string }

const isPicture = (p: unknown): p is string => typeof p === 'string' && p.length <= PICTURE_MOST && /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/]+=?=?$/.test(p);
/** What the player wrote, as it counts: without spaces around it. */
export const wordsOf = (text: string): string => text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, WORDS_MOST);

export function parcelOf(r: Report, pic: string | null): Parcel {
  let data = plainJson(r);
  // (Six characters for one: a long text in another script, with a large rig, could be too much.)
  if (data.length > REPORT_MOST) data = plainJson({ ...r, rig: '' });
  if (data.length > REPORT_MOST) data = plainJson({ ...r, rig: '', errors: [] });
  return { data, pic: isPicture(pic) ? pic : '' };
}
export const parcelFields = (p: Parcel): Record<string, string | number> => ({ v: 1, data: p.data, ...(p.pic ? { pic: p.pic } : {}) });

/** What waits. The player may have written it offline, in the bus. */
export const reportBox = (store: KeyStore, sched: Scheduler, send: (p: Parcel) => Promise<Answer>): Outbox<Parcel> => new Outbox<Parcel>({
  store, sched, key: REPORTS_KEY, most: 3, keepMs: 30 * 86_400_000, send,
  ok: (x): x is Parcel => typeof (x as Parcel | null)?.data === 'string' && (x as Parcel).data.length <= REPORT_MOST && ((x as Parcel).pic === '' || isPicture((x as Parcel).pic)),
  // (The saves of the player need the room more than a picture does.)
  less: p => ({ ...p, pic: '' }),
});

// ---------------------------------------------------------------- what else is sent, in words

const GAMES: Record<Scene['game'], string> = { '': 'None', mission: 'Mission', solo: 'Match against bots', code: 'Room with a code', open: 'Public room' };
const SCREENS: Record<string, string> = { menu: 'Start menu', campaign: 'List of missions', public: 'List of public rooms', lobby: 'Lobby', game: 'Game' };
/** Every value that goes along, as the player can read it before sending. */
export function facts(r: Report): [string, string][] {
  const d = r.device, yes = (b: boolean): string => (b ? 'Yes' : 'No');
  const all: [string, string | number][] = [
    ['Version', r.app], ['Time (UTC)', r.at.replace('T', ' ').replace('Z', '')], ['Screen', SCREENS[r.screen] ?? r.screen], ['Kind of game', GAMES[r.game]],
    ...(r.game === '' ? [] : [
      ['Mission', r.mission], ['Map', r.map], ['Gravity', r.gravity], ['Part of the game', r.phase], ['Round', r.round || ''], ['Players', r.players || ''], ['Of these bots', r.game === 'mission' ? '' : String(r.bots)],
      ['Live rounds', r.game === 'mission' ? '' : yes(r.live)], ['Teams', r.game === 'mission' ? '' : yes(r.teams)], ['This device is the host', r.game === 'code' || r.game === 'open' ? yes(r.host) : ''], ['Number of the battlefield', r.seed || ''],
    ] as [string, string | number][]),
    ['Device', [{ phone: 'Phone', tablet: 'Tablet', computer: 'Computer' }[d.kind], d.model].filter(Boolean).join(', ')], ['System', d.sys], ['Browser', d.web], ['Installed as an app', yes(d.installed)], ['Size of the page', d.view.replace('x', ' x ')],
    ['Pixel density', d.ratio || ''], ['Memory', d.mem ? `${d.mem} GB` : ''], ['Processor cores', d.cores || ''], ['Language', d.lang], ['Asks to save data', yes(d.saves)], ['Asks for less movement', yes(d.calm)], ['Pictures behind the menu', ['', 'Shown', 'Not shown'][d.art]!],
    ['Pictures per second', r.ms ? `${Math.round(1000 / r.ms)}, in slow moments ${Math.round(1000 / Math.max(1, r.slow))}` : ''], ['Connection', r.link], ['A room could not be reached', r.fail], ['Errors of the program', r.errors.join('\n')], ['Your rig', r.rig],
  ];
  return all.flatMap(([k, v]) => (v === '' ? [] : [[k, String(v)] as [string, string]]));
}

// ---------------------------------------------------------------- reading them

/** A report as it is stored. Anybody can have written it, so nothing is taken for granted. Null: it cannot be read. */
export function readReport(x: Record<string, unknown>): { report: Report; pic: string; done: boolean } | null {
  let d: unknown = null;
  try { d = JSON.parse(String(x.data)); } catch { return null; }
  if (typeof d !== 'object' || d === null) return null;
  const from = d as Record<string, unknown>, dev = (typeof from.device === 'object' && from.device !== null ? from.device : {}) as Record<string, unknown>;
  const s = (v: unknown, most = 200): string => (typeof v === 'string' ? v.slice(0, most) : ''), n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const kind = s(from.kind), game = s(from.game), dk = s(dev.kind);
  return {
    pic: isPicture(x.pic) ? x.pic : '', done: x.done === true,
    report: {
      kind: Object.hasOwn(REPORT_KINDS, kind) ? kind as ReportKind : 'other', text: s(from.text, WORDS_MOST), app: s(from.app, 24), at: s(from.at, 24), screen: s(from.screen, 20), game: Object.hasOwn(GAMES, game) ? game as Scene['game'] : '',
      phase: s(from.phase, 20), round: n(from.round), players: n(from.players), bots: n(from.bots), host: from.host === true, live: from.live === true, teams: from.teams === true, mission: s(from.mission, 20), map: s(from.map, 40), gravity: s(from.gravity, 20), seed: n(from.seed),
      rig: s(from.rig, RIG_MOST), link: s(from.link), fail: s(from.fail), ms: n(from.ms), slow: n(from.slow), errors: Array.isArray(from.errors) ? from.errors.slice(0, 5).map(e => s(e)) : [],
      device: { kind: dk === 'phone' || dk === 'tablet' ? dk : 'computer', model: s(dev.model, 40), sys: s(dev.sys, 24), web: s(dev.web, 24), installed: dev.installed === true, view: s(dev.view, 11), ratio: n(dev.ratio), mem: n(dev.mem), cores: n(dev.cores), lang: s(dev.lang, 3), saves: dev.saves === true, calm: dev.calm === true, art: dev.art === 1 || dev.art === 2 ? dev.art : 0 },
    },
  };
}
