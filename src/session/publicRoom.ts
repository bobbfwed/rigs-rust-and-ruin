// What is different in a public room (docs/public-rooms.md). The people in it are strangers, and so is the host: a page shows no words
// that somebody else has written, except the players' names.

import type { LogEntry } from './room';
import { LOG_TEXT_MAX, NAME_MAX, TEAM_NAMES, cleanName } from './room';

// Format characters (direction controls, zero-width ones, tags) and letters that show nothing: with them two different names look the same,
// or a name turns the text around it.
const UNSEEN = /[\p{Cf}\u115f\u1160\u2800\u3164\uffa0]/gu;
// More than two marks on one letter are no writing, but a tower that covers the lines above.
const TOWER = /(\p{M}{2})\p{M}+/gu;
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

/** A stranger's name as it is shown. May be empty. */
export function cleanPublicName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const seen = cleanName(raw.slice(0, 200).replace(/[\u0080-\u009f\u2028\u2029]/g, ' ').replace(UNSEEN, '').replace(TOWER, '$1'));
  // (Cut first: half a character may be left at the end.)
  return seen.slice(0, NAME_MAX).replace(LONE_SURROGATE, '').trim();
}

/** The device tokens of removed players go with the room when another player takes it over, but nobody may learn a token from it: so only this much of each. */
export function tokenMark(token: string): string {
  // Two numbers of 32 bits, of which 53 are kept. A token has 128 random bits: it cannot be told from this.
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < token.length; i++) {
    const c = token.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
/** So many removed players are remembered. */
export const BARRED_MAX = 100;
export function barredOf(x: unknown): string[] {
  return Array.isArray(x) ? x.filter((m): m is string => typeof m === 'string' && /^[0-9a-z]{1,11}$/.test(m)).slice(-BARRED_MAX) : [];
}

// ── The log ────────────────────────────────────────────────────────────────────
// Its lines are shown as notices, and the host writes them. Here only sentences the game itself has are taken, about somebody who sits at the table.

const BOT = '(?:an easy|a medium|a hard) bot';
const LINES: readonly RegExp[] = [
  'Back in the lobby for another match\\.', 'The match ends in a draw\\.', 'The match begins\\.',
  '(.+) took over as host\\.', '(.+) plays their own seat again\\.', '(.+) is back\\.', '(.+) left the table\\.', '(.+) lost the connection\\.',
  '(.+) wins the match\\.', 'A bot now plays for (.+)\\.', 'A bot plays for (.+) until they return\\.',
  '(.+) was removed by the host; a bot plays their seat\\.', `(.+) is now ${BOT}\\.`, `${BOT} now plays (.+)'s seat\\.`,
  `${BOT} now plays for (.+)\\.`, `${BOT} will play for (.+) if they do not return in time\\.`, '(.+) takes over seat [1-8]\\.',
].map(l => new RegExp(`^${l}$`, 'i'));
const TEAM_WINS = new RegExp(`^(?:${TEAM_NAMES.join('|')}) wins the match: (.+)\\.$`);

/** Whether a line of the log is one of the game's own sentences about players with these names. */
export function isKnownLine(text: string, names: readonly string[]): boolean {
  const team = TEAM_WINS.exec(text);
  if (team) return names.filter(n => team[1]!.includes(n)).reduce((rest, n) => rest.replace(n, ''), team[1]!).replace(/[, ]/g, '') === '';
  return LINES.some(l => {
    const m = l.exec(text);
    return m !== null && (m[1] === undefined || names.includes(m[1]));
  });
}

export function knownLines(log: readonly LogEntry[], names: readonly string[]): LogEntry[] {
  return log.filter(e => e.text.length <= LOG_TEXT_MAX && isKnownLine(e.text, names));
}

// ── Refusals ───────────────────────────────────────────────────────────────────

const REFUSALS: Readonly<Record<string, string>> = {
  COLOR_TAKEN: 'Another player already uses that colour.', BAD_NAME: 'That name cannot be used.', NOT_HOST: 'Only the host can do that.',
  NOT_IN_LOBBY: 'The match has already started.', NOT_PLANNING: 'It is too late to change that.', NO_SEAT: 'You do not have a seat.',
};
/** Why a stranger's page refused something, in this page's own words. */
export function refusalText(code: string): string { return Object.hasOwn(REFUSALS, code) ? REFUSALS[code]! : 'The host did not accept that.'; }

/** The version a stranger's page says it has, or null if that is no version. */
export function plainVersion(app: string | null): string | null {
  return app !== null && /^(?:dev|\d{1,3}\.\d{1,3}\.\d{1,3}(?:\+[0-9a-f]{1,40})?)$/.test(app) ? app : null;
}
