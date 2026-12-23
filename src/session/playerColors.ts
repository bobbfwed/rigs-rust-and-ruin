// The player colours: the one place they are defined. Seat order is colour order. Each colour also
// has an emblem (a plain shape drawn next to it), so nobody has to tell players apart by colour alone.
//
// The shades follow the chosen look ("Blue hour"), moved by calculation only as far as needed: all are
// light enough for the night picture, and every pair stays clearly apart also for red-, green- and
// blue-blind eyes (playerColors.test.ts checks it).

export const PLAYER_COLORS = [
  { id: 'blue', name: 'Blue', hex: '#0d77f7', emblem: 'square' },
  { id: 'red', name: 'Red', hex: '#dd043d', emblem: 'triangle' },
  { id: 'yellow', name: 'Yellow', hex: '#fec727', emblem: 'circle' },
  { id: 'green', name: 'Green', hex: '#82d868', emblem: 'diamond' },
  { id: 'sky', name: 'Cyan', hex: '#38f6f3', emblem: 'ring' },
  { id: 'pink', name: 'Pink', hex: '#df34a9', emblem: 'cross' },
  { id: 'white', name: 'White', hex: '#fff6cf', emblem: 'star' },
  { id: 'violet', name: 'Violet', hex: '#d095ff', emblem: 'bars' },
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
