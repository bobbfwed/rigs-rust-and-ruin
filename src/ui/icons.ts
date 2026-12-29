// Inline SVG icons and the players' emblems. The SVG text is a fixed constant of this file; colours
// come only from the fixed table of player colours.

import type { SeatColor } from '../session/room';
import type { Emblem } from '../session/playerColors';
import { PLAYER_COLOR_HEX, PLAYER_COLOR_NAME, PLAYER_EMBLEM } from '../session/playerColors';

export const COLORS: Readonly<Record<SeatColor, string>> = PLAYER_COLOR_HEX;
export const COLOR_NAME: Readonly<Record<SeatColor, string>> = PLAYER_COLOR_NAME;

const svg = (body: string, vb = '0 0 24 24'): string => `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${body}</svg>`;
const line = (d: string, w = 2): string => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

const BUBBLE = 'M5 4.5h14A2 2 0 0 1 21 6.5v9a2 2 0 0 1-2 2h-8.2L6 21v-3.5H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z';

const ICONS = {
  check: line('M5 12.5l4.5 4.5L19 7.5', 3),
  cross: line('M6.5 6.5l11 11M17.5 6.5l-11 11', 2.8),
  link: line('M10 14a4 4 0 0 0 5.7 0l3.2-3.2a4 4 0 0 0-5.7-5.7l-1.3 1.3M14 10a4 4 0 0 0-5.7 0l-3.2 3.2a4 4 0 0 0 5.7 5.7l1.3-1.3'),
  leave: line('M10 4.5H5.5v15H10M14.5 8l4 4-4 4M18.5 12H9'),
  install: `<rect x="6" y="2.5" width="12" height="19" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/>${line('M12 7v7.5M9 11.5l3 3 3-3', 1.8)}`,
  bot: `<rect x="4.5" y="7.5" width="15" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="9.5" cy="13" r="1.4" fill="currentColor"/><circle cx="14.5" cy="13" r="1.4" fill="currentColor"/>${line('M12 7.5V4.2M2.6 11.5v3.5M21.4 11.5v3.5', 1.9)}`,
  host: '<path d="M4 17.5 3 7.5l5 4 4-6 4 6 5-4-1 10z" fill="currentColor"/>',
  wifi: `${line('M3 9.5a13 13 0 0 1 18 0M6 12.8a8.5 8.5 0 0 1 12 0M9 16a4 4 0 0 1 6 0')}<circle cx="12" cy="19" r="1.4" fill="currentColor"/>`,
  play: '<path d="M8 5.5v13l10-6.5z" fill="currentColor"/>',
  sound: `<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/>${line('M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11')}`,
  muted: `<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/>${line('M15.5 9.5l5 5M20.5 9.5l-5 5')}`,
  expand: line('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'),
  shrink: line('M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5'),
  skip: '<path d="M5 6v12l7-6zM12.5 6v12l7-6z" fill="currentColor"/>',
  download: line('M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5M4.5 19.5h15'),
  upload: line('M12 14.500V3.500M7.500 8 12 3.500 16.500 8M4.500 19.500h15'),
  chat: `<path d="${BUBBLE}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>${line('M7.5 9.5h9M7.5 13h6', 1.9)}`,
  chatOff: `<path d="${BUBBLE}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>${line('M3.5 3.5l17 17', 2.4)}`,
} as const;

export type IconName = keyof typeof ICONS;

function made(tag: 'i' | 'span', cls: string, markup: string): HTMLElement {
  const el = document.createElement(tag);
  el.className = cls;
  el.innerHTML = markup; // constant markup from this file
  return el;
}

export function icon(name: IconName, cls = 'ic'): HTMLElement {
  return made('i', cls, svg(ICONS[name]));
}

const EMBLEMS: Record<Emblem, string> = {
  square: '<rect x="5" y="5" width="14" height="14"/>',
  triangle: '<path d="M12 3.5 21 19.5H3z"/>',
  circle: '<circle cx="12" cy="12" r="8"/>',
  diamond: '<path d="M12 2.5 20.5 12 12 21.5 3.5 12z"/>',
  ring: '<path fill-rule="evenodd" d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 5a4 4 0 1 1 0 8 4 4 0 0 1 0-8z"/>',
  cross: '<path d="M9 3.5h6V9h5.5v6H15v5.5H9V15H3.5V9H9z"/>',
  star: '<path d="m12 2.5 2.8 6.4 7 .7-5.3 4.6 1.6 6.8-6.1-3.6L5.9 21l1.6-6.8-5.3-4.6 7-.7z"/>',
  bars: '<path d="M4 4h4v16H4zM10 4h4v16h-4zM16 4h4v16h-4z"/>',
};

/** A player's emblem in their colour: the shape says who it is even where the colours look alike. */
export function emblem(color: SeatColor, cls = 'emblem'): HTMLElement {
  return made('span', cls, svg(`<g fill="${COLORS[color]}">${EMBLEMS[PLAYER_EMBLEM[color]]}</g>`));
}

/** The game's mark, as in public/icons/icon.svg: a truss triangle with a glowing dot. */
export function mark(cls: string): HTMLElement {
  return made('span', cls, svg('<g fill="none" stroke="#dcebf7" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path d="M32 8 58 54H6z"/><path d="M19 31h26L32 54z"/></g><circle cx="32" cy="39" r="9" fill="#ffb45e" opacity=".35"/><circle cx="32" cy="39" r="5" fill="#ffb45e"/>', '0 0 64 64'));
}
