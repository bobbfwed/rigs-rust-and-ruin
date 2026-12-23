// The player colours: the one place they are defined. Seat order is colour order. Each colour also
// has an emblem (a plain shape drawn next to it), so nobody has to tell players apart by colour alone.
//
// The shades were chosen by calculation: all are light enough for the dark dusk picture, and every
// pair stays clearly apart also for red-, green- and blue-blind eyes (playerColors.test.ts checks it).

export const PLAYER_COLORS = [
  { id: 'blue', name: 'Blue', hex: '#2680c8', emblem: 'square' },
  { id: 'red', name: 'Red', hex: '#e8430b', emblem: 'triangle' },
  { id: 'yellow', name: 'Yellow', hex: '#f4cd25', emblem: 'circle' },
  { id: 'green', name: 'Green', hex: '#1bd96b', emblem: 'diamond' },
  { id: 'sky', name: 'Sky', hex: '#add0ff', emblem: 'ring' },
  { id: 'pink', name: 'Pink', hex: '#e8859e', emblem: 'cross' },
  { id: 'white', name: 'White', hex: '#fffed7', emblem: 'star' },
  { id: 'violet', name: 'Violet', hex: '#8a57ff', emblem: 'bars' },
] as const;

export type PlayerColor = typeof PLAYER_COLORS[number]['id'];
export type Emblem = typeof PLAYER_COLORS[number]['emblem'];

/** The colours in seat order. */
export const PLAYER_COLOR_IDS: readonly PlayerColor[] = PLAYER_COLORS.map(c => c.id);

const table = <T>(pick: (c: typeof PLAYER_COLORS[number]) => T): Readonly<Record<PlayerColor, T>> =>
  Object.fromEntries(PLAYER_COLORS.map(c => [c.id, pick(c)])) as Record<PlayerColor, T>;

/** Each colour as a CSS hex string. */
export const PLAYER_COLOR_HEX = table<string>(c => c.hex);
/** Each colour's name in interface text ("Blue"). */
export const PLAYER_COLOR_NAME = table<string>(c => c.name);
export const PLAYER_EMBLEM = table<Emblem>(c => c.emblem);
