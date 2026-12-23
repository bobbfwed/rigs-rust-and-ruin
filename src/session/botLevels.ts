// The bot levels a seat can have. Only the names live here; what a level does is the rules' business
// (GameRules.botPlan).

export type BotLevel = 'easy' | 'medium' | 'hard';

export interface BotLevelInfo { id: BotLevel; label: string }

export const BOT_LEVELS: readonly BotLevelInfo[] = [
  { id: 'easy', label: 'Easy Bot' },
  { id: 'medium', label: 'Medium Bot' },
  { id: 'hard', label: 'Hard Bot' },
];

export const DEFAULT_BOT_LEVEL: BotLevel = 'medium';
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

/**
 * A name the host gave a bot seat automatically: a level's label, or that label with the number
 * dedupeName adds ("Hard Bot 2"). Any other name was chosen by a person (a player's seat handed to a
 * bot keeps the player's name) and is never replaced.
 */
export function isAutoBotName(name: string): boolean {
  const t = name.trim().toLowerCase();
  return BOT_LEVELS.some(b => {
    const l = b.label.toLowerCase();
    return t === l || (t.startsWith(`${l} `) && /^[1-9]\d*$/.test(t.slice(l.length + 1)));
  });
}
