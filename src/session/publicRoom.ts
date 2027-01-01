// What is different in a public room (docs/public-rooms.md). The people in it are strangers, and so is the host: a page shows no words
// that somebody else has written, except the players' names.

import type { LogEntry } from './room';
import { niceName } from './nameFilter';
import { sha256 } from './sha256';
import { LOG_TEXT_MAX, NAME_MAX, TEAM_NAMES, cleanName } from './room';

// Format characters (direction controls, zero-width ones, tags) and letters that show nothing: with them two different names look the same,
// or a name turns the text around it.
const UNSEEN = /[\p{Cf}\u115f\u1160\u2800\u3164\uffa0]/gu;
// More than two marks on one letter are no writing, but a tower that covers the lines above.
const TOWER = /(\p{M}{2})\p{M}+/gu;
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

/** A name without what cannot be seen or hides something, cut to length. */
function seenName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // (Until nothing changes: what is taken out may bring two halves of a character together, or the accents of a tower.)
  let seen = raw.slice(0, 200);
  for (let before = ''; before !== seen;) {
    before = seen;
    seen = cleanName(seen.replace(LONE_SURROGATE, '').replace(/[\u0080-\u009f\u2028\u2029]/g, ' ').replace(UNSEEN, '').replace(TOWER, '$1')).slice(0, NAME_MAX).trim();
  }
  return seen;
}

/** A stranger's name as it is shown, with cute words in the place of offensive ones. Once cleaned it stays as it is. May be empty. */
export function cleanPublicName(raw: unknown): string { return niceName(seenName(raw)); }

/** Whether the others in a public room see this name as it was written, without a cute word put into it. */
export function isNiceName(raw: unknown): boolean { return cleanPublicName(raw) === seenName(raw); }

/**
 * What a page says about its device in a public room instead of the device's token (which opens the seats of this player in every room):
 * the same whenever it comes back into this room, and of no use in any other.
 */
export function roomToken(token: string, code: string): string { return sha256(`rrr-public-token|${code}|${token}`); }

/**
 * Whose seat it is, for everybody to read: so whoever takes the room over knows it as well, and knows whom the host before removed. It must be
 * impossible to find a token that fits a mark, or anybody could take any seat; so 160 bits of a real hash.
 */
export function seatMark(roomsToken: string): string { return sha256(`rrr-public-seat|${roomsToken}`).slice(0, 40); }
export const isMark = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{40}$/.test(x);
/** So many removed players are remembered. */
export const BARRED_MAX = 100;
export function barredOf(x: unknown): string[] {
  return Array.isArray(x) ? x.filter(isMark).slice(-BARRED_MAX) : [];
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
