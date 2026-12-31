// What can be said in a public room (docs/public-rooms.md): strangers meet there, so nobody types. A message is the id of a row of
// these tables, and every page takes the words from its own copy of them. A new phrase or picture is one more row.

interface Row { id: string; text: string }

/** Short, dry, and nothing that puts anybody down. The plain useful ones come first. */
export const PHRASES = [
  { id: 'hello', text: 'Hello, everyone.' },
  { id: 'ready', text: 'Ready when you are.' },
  { id: 'moment', text: 'One moment.' },
  { id: 'luck', text: 'Good luck. Bring spare bolts.' },
  { id: 'thanks', text: 'Thank you.' },
  { id: 'sorry', text: 'Sorry about that.' },
  { id: 'game', text: 'Good game.' },
  { id: 'again', text: 'One more round?' },
  { id: 'bye', text: 'I have to go. That was fun.' },
  { id: 'left', text: 'I take the left side.' },
  { id: 'right', text: 'I take the right side.' },
  { id: 'same', text: "Let's aim at the same rig." },
  { id: 'nice', text: 'Nice shot.' },
  { id: 'fine', text: 'That is a fine rig.' },
  { id: 'close', text: 'That was close.' },
  { id: 'planned', text: 'Exactly as planned.' },
  { id: 'held', text: 'It held. I am as surprised as you are.' },
  { id: 'stood', text: 'It was standing a second ago.' },
  { id: 'bolt', text: 'I knew I forgot a bolt.' },
  { id: 'rust', text: 'Only the rust was holding it together.' },
  { id: 'wind', text: 'I blame the wind.' },
  { id: 'ground', text: 'There used to be ground here.' },
] as const satisfies readonly Row[];

/** They stand over the rig of whoever sent them for a moment. */
export const EMOJI = [
  { id: 'e-up', text: '👍' },
  { id: 'e-clap', text: '👏' },
  { id: 'e-laugh', text: '😂' },
  { id: 'e-wow', text: '😮' },
  { id: 'e-uhoh', text: '😬' },
  { id: 'e-cry', text: '😭' },
  { id: 'e-fire', text: '🔥' },
  { id: 'e-wrench', text: '🔧' },
] as const satisfies readonly Row[];

export type SayId = (typeof PHRASES)[number]['id'] | (typeof EMOJI)[number]['id'];

const TEXT: ReadonlyMap<string, string> = new Map([...PHRASES, ...EMOJI].map(r => [r.id, r.text]));

export function isSay(x: unknown): x is SayId { return typeof x === 'string' && TEXT.has(x); }
export function sayText(id: SayId): string { return TEXT.get(id)!; }
export function isEmoji(id: SayId | undefined): boolean { return EMOJI.some(e => e.id === id); }
