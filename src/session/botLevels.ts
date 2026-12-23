// The bot levels a seat can have, and the names of bots. Only the words live here; what a level does is the rules' business
// (GameRules.botPlan).

export type BotLevel = 'easy' | 'medium' | 'hard';

export interface BotLevelInfo { id: BotLevel; label: string }

export const BOT_LEVELS: readonly BotLevelInfo[] = [
  { id: 'easy', label: 'Easy Bot' },
  { id: 'medium', label: 'Medium Bot' },
  { id: 'hard', label: 'Hard Bot' },
];

/** Easy, so that a first match can be won. */
export const DEFAULT_BOT_LEVEL: BotLevel = 'easy';
/** The bot that plans for a player who is away, or whom the host removed. */
export const STAND_IN_BOT: BotLevel = 'medium';

export function isBotLevel(x: unknown): x is BotLevel {
  return BOT_LEVELS.some(b => b.id === x);
}

export function botLabel(id: BotLevel): string {
  return BOT_LEVELS.find(b => b.id === id)!.label;
}

/** A label with its article: "An Easy Bot", "A Hard Bot". */
export function articled(label: string): string {
  return `${/^[aeiou]/i.test(label) ? 'An' : 'A'} ${label}`;
}

/** What bots are called. Short, so that they fit on a phone; the level is shown beside the name in the lobby. */
export const BOT_NAMES: readonly string[] = [
  'Bolt', 'Gasket', 'Spanner', 'Crank', 'Flange', 'Washer', 'Girder', 'Shim', 'Cotter', 'Dowel', 'Mallet', 'Piston',
  'Swivel', 'Cleat', 'Trestle', 'Bracket', 'Ferrule', 'Scrap', 'Dent', 'Wobble', 'Leftover', 'Oops', 'Grease', 'Bodge',
];

/** A bot's name that nobody at the table has, from a random number on; with a number behind it if all are taken. */
export function botName(taken: readonly string[], random: number): string {
  const used = new Set(taken.map(t => t.trim().toLowerCase()));
  for (let i = 0; i < BOT_NAMES.length; i++) {
    const name = BOT_NAMES[(random + i) % BOT_NAMES.length]!;
    if (!used.has(name.toLowerCase())) return name;
  }
  return `Bot ${taken.length + 1}`;
}
