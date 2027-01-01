// What can be set: the keys, the buttons of a controller, the buttons on the glass and the kinds of sound, each as a row of a table with the
// words the settings show for it. The digits (guns, materials), Escape, Enter and Tab keep their meaning and are not in here.

/** Where a key counts. What can count at the same time cannot have the same key. */
export type Where = 'battle' | 'mission' | 'build' | 'both';

interface KeyRow { name: string; where: Where; keys: readonly string[] }
const KEY_ROWS = {
  left: { name: 'Drive left', where: 'battle', keys: ['KeyA', 'ArrowLeft'] },
  right: { name: 'Drive right', where: 'battle', keys: ['KeyD', 'ArrowRight'] },
  jump: { name: 'Hop, thrust', where: 'battle', keys: ['KeyW', 'ArrowUp'] },
  brace: { name: 'Brace', where: 'battle', keys: ['KeyS', 'ArrowDown'] },
  fire: { name: 'Fire', where: 'battle', keys: ['Space'] },
  leanl: { name: 'Lean left', where: 'battle', keys: ['KeyQ'] },
  leanr: { name: 'Lean right', where: 'battle', keys: ['KeyE'] },
  guards: { name: 'Shields', where: 'battle', keys: ['KeyF'] },
  // (R begins a mission anew, so C does it there. In a match both do.)
  surge: { name: 'Overcharge (twice)', where: 'battle', keys: ['KeyR', 'KeyC'] },
  eject: { name: 'Eject the Core (twice)', where: 'battle', keys: ['KeyX'] },
  auto: { name: 'Balancing on, off', where: 'battle', keys: ['KeyG'] },
  level: { name: 'Push up, with legs', where: 'battle', keys: ['KeyT'] },
  again: { name: 'Try again', where: 'mission', keys: ['KeyR'] },
  back: { name: 'Back to building', where: 'mission', keys: ['KeyB'] },
  view: { name: 'My rig, wide view', where: 'both', keys: ['KeyM'] },
  lift: { name: 'Lift the rig', where: 'build', keys: ['KeyL'] },
} satisfies Record<string, KeyRow>;
export type KeyAction = keyof typeof KEY_ROWS;
export const KEYS: Readonly<Record<KeyAction, KeyRow>> = KEY_ROWS;
export const KEY_ACTIONS = Object.keys(KEY_ROWS) as KeyAction[];
/** So many keys can do the same. */
export const KEYS_MOST = 2;

interface PadRow { name: string; buttons: readonly number[] }
/** By the numbers of the "standard" layout that browsers give every usual controller. */
const PAD_ROWS = {
  fire: { name: 'Fire', buttons: [7] },
  jump: { name: 'Hop, thrust', buttons: [6, 0] },
  brace: { name: 'Brace', buttons: [1] },
  less: { name: 'Less power', buttons: [4] },
  more: { name: 'More power', buttons: [5] },
  leanl: { name: 'Lean left', buttons: [14] },
  leanr: { name: 'Lean right', buttons: [15] },
  guns: { name: 'Next gun, or all', buttons: [12] },
  auto: { name: 'Balancing on, off', buttons: [13] },
  guards: { name: 'Shields', buttons: [2] },
  surge: { name: 'Overcharge (twice)', buttons: [3] },
  level: { name: 'Push up, with legs', buttons: [10] },
  eject: { name: 'Eject the Core (twice)', buttons: [8] },
} satisfies Record<string, PadRow>;
export type PadAction = keyof typeof PAD_ROWS;
export const PAD: Readonly<Record<PadAction, PadRow>> = PAD_ROWS;
export const PAD_ACTIONS = Object.keys(PAD_ROWS) as PadAction[];
/** Opens the menu everywhere, so that nobody can lock themselves out. */
export const PAD_MENU = 9;
const PAD_LAST = 16;

interface TouchRow { name: string; least: number; most: number }
/** How small and how large each can be made: never smaller than a finger needs (44 px). */
const TOUCH_ROWS = {
  stick: { name: 'Driving stick', least: 0.75, most: 1.6 },
  ring: { name: 'Aiming ring', least: 0.75, most: 1.6 },
  fire: { name: 'Fire', least: 0.75, most: 1.8 },
  jump: { name: 'Hop, thrust', least: 0.75, most: 1.8 },
  brace: { name: 'Brace', least: 0.75, most: 1.8 },
  eject: { name: 'Eject', least: 0.8, most: 1.8 },
  surge: { name: 'Overcharge', least: 0.95, most: 1.8 },
  rim: { name: 'Rim fires', least: 0.95, most: 1.8 },
  tools: { name: 'Guns and tools', least: 0.95, most: 1.4 },
  bars: { name: 'Core and fuel', least: 0.8, most: 1.6 },
} satisfies Record<string, TouchRow>;
export type TouchId = keyof typeof TOUCH_ROWS;
export const TOUCH: Readonly<Record<TouchId, TouchRow>> = TOUCH_ROWS;
export const TOUCH_IDS = Object.keys(TOUCH_ROWS) as TouchId[];

/** `all` is over the others. */
const SOUND_ROWS = {
  all: { name: 'Everything', level: 0.7 },
  battle: { name: 'Weapons and explosions', level: 1 },
  engines: { name: 'Engines and creaking', level: 1 },
  ui: { name: 'Buttons and signals', level: 1 },
  wind: { name: 'Wind', level: 1 },
} satisfies Record<string, { name: string; level: number }>;
export type SoundGroup = keyof typeof SOUND_ROWS;
export const SOUNDS: Readonly<Record<SoundGroup, { name: string; level: number }>> = SOUND_ROWS;
export const SOUND_GROUPS = Object.keys(SOUND_ROWS) as SoundGroup[];

/** Keys that stay what they are. */
export const mayBind = (code: string): boolean => /^[A-Z][A-Za-z0-9]{1,23}$/.test(code) && !/^(Escape|Enter|Tab|Digit\d|F\d+|Control.*|Alt.*|Meta.*|Shift.*|OS.*|CapsLock|ContextMenu|Backspace|Delete|Unidentified)$/.test(code);
export const isPadButton = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= PAD_LAST && n !== PAD_MENU;

const overlap = (a: Where, b: Where): boolean => a === 'both' || b === 'both' || (a === 'build') === (b === 'build');
/** Whether two of them can be meant by one key. (Trying again and the overcharge may share one: in a mission it is the former.) */
export const clashes = (a: KeyAction, b: KeyAction): boolean => a !== b && overlap(KEYS[a].where, KEYS[b].where) && !(a === 'again' && b === 'surge') && !(a === 'surge' && b === 'again');

const NAMED: Readonly<Record<string, string>> = {
  Space: 'Space', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: '\'', Backquote: '`',
  Backslash: '\\', IntlBackslash: '<', Comma: ',', Period: '.', Slash: '/', PageUp: 'PgUp', PageDown: 'PgDn', Insert: 'Ins', Home: 'Home', End: 'End',
};
/** What stands on the key. */
export function keyName(code: string): string {
  if (NAMED[code]) return NAMED[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  return code.startsWith('Numpad') ? `Num ${code.slice(6)}` : code;
}
const BUTTONS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →', 'Home'] as const;
const BUTTONS_SHAPES = ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →', 'PS'] as const;
/** What stands on the button. `shapes`: a controller with shapes instead of letters. */
export const buttonName = (n: number, shapes = false): string => (shapes ? BUTTONS_SHAPES : BUTTONS)[n] ?? String(n);
