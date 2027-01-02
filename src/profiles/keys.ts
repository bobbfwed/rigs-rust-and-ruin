// Several players on one device: which of the things kept on it belong to a player and which to the device. The first profile has the keys the game has always had; every other
// one has its own, with the number of its place in them: `rrr.campaign` and `rrr.2.campaign`. Everything else in the game goes on using the plain names.

/** The places for profiles. '' is the first one: it is always there. (The same in firestore.rules.) */
export const SLOTS = ['', '2', '3', '4', '5', '6'] as const;
export type Slot = (typeof SLOTS)[number];
export const isSlot = (x: unknown): x is Slot => (SLOTS as readonly unknown[]).includes(x);

/**
 * What each player has for themselves: name, progress, rigs, statistics, settings, the match against bots that waits, the hints they have seen, and whose account it is a copy of.
 * Not in it, so the same for all: which device this is (`rrr.token`), what is counted for the maker of the game, sound off, full screen.
 */
const OWN: ReadonlySet<string> = new Set([
  'rrr.name', 'rrr.campaign', 'rrr.designs', 'rrr.stats', 'rrr.stats.here', 'rrr.settings', 'rrr.solo', 'rrr.orders', 'rrr.balance',
  'rrr.hints', 'rrr.tips', 'rrr.hint-part', 'rrr.hands', 'rrr.account', 'rrr.account.asked',
]);
export const OWN_KEYS: readonly string[] = [...OWN];

/** Where this is kept for the player in that place. */
export const keyIn = (slot: Slot, key: string): string => (slot !== '' && OWN.has(key) ? `rrr.${slot}.${key.slice(4)}` : key);
/** The plain name of something another tab has written; null: it belongs to another player. */
export function plainOf(slot: Slot, key: string): string | null {
  const m = /^rrr\.([2-6])\.(.+)$/.exec(key);
  if (m) return m[1] === slot ? `rrr.${m[2]!}` : null;
  return slot !== '' && OWN.has(key) ? null : key;
}

let here: Slot = '', shut = false;
/** Whose page this is. Set once, before anything is read (main.ts); another player means another page. */
export function playAs(slot: Slot): void { here = slot; }
export const ownKey = (key: string): string => keyIn(here, key);
/** The page is about to be loaded anew, because its place belongs to somebody else now or to nobody: what it still wants to write down may not get there. */
export function letGo(): void { shut = true; }
export const mayWrite = (key: string): boolean => !shut || !OWN.has(key);
