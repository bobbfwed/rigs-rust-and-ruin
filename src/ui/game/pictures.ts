// Icons of the game screen. Constant markup from this file only.

const line = (d: string, w = 2): string => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const full = (d: string): string => `<path d="${d}" fill="currentColor"/>`;

const ART = {
  left: full('M15 5 7 12l8 7z'), right: full('m9 5 8 7-8 7z'),
  hop: line('M4 18c2-11 12-13 15-5M19 7v6h-6'), brace: line('M12 4v9M6 20l6-7 6 7M4 20h16'),
  leanl: `${line('M5 11a7.5 7.5 0 1 1 2.5 7.5')}${line('M5 5v6h6')}`, leanr: `${line('M19 11a7.5 7.5 0 1 0-2.5 7.5')}${line('M19 5v6h-6')}`,
  upright: line('M12 20V5M7 10l5-5 5 5M5 20h14'),
  auto: `${line('M8 20l4-8 4 8zM4 20h16')}${line('M4.5 12a7.5 7.5 0 0 1 14.2-3.4M19.5 3.8v5h-5')}`,
  trace: `${line('M3 19c3-12 11-15 17-6', 1.8)}${line('M17 17l5 5M22 17l-5 5', 2)}`,
  fire: `<circle cx="9" cy="14" r="5" fill="currentColor"/>${line('m14 9 5-5M16 13h5M10 7V3')}`,
  // The aiming ring, and the knob that has reached its rim.
  rim: `<circle cx="10.5" cy="13.5" r="8" fill="none" stroke="currentColor" stroke-width="2"/>${line('M10.5 13.5 13 11', 2.2)}<circle cx="16.6" cy="7.4" r="3.6" fill="currentColor"/>${line('M20.600 3.400 22 2M16.600 1.800V.8M22.200 7.400h1', 1.8)}`,
  guard: line('M4 17a8 8 0 0 1 16 0M8 17a4 4 0 0 1 8 0'), overcharge: full('M13 3 6 13h5l-1 8 8-11h-6z'),
  eject: `${full('M12 4 5 13h14z')}${line('M5 18h14')}`,
  down: line('M6 9.5l6 6 6-6', 2.6),
  bin: line('M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5'), undo: line('M8 5 4 9l4 4M4 9h9a6 6 0 0 1 0 12h-3'), redo: line('m16 5 4 4-4 4M20 9h-9a6 6 0 0 0 0 12h3'),
  mate: line('M5 12l7-6 7 6M5 19l7-6 7 6', 2.6),
  first: full('M6 5h2.6v14H6zM19 5.5v13L9.5 12z'), pause: full('M7 5.5h3.6v13H7zM13.4 5.5H17v13h-3.6z'),
  minus: line('M5 12h14', 2.6), plus: line('M5 12h14M12 5v14', 2.6), play: full('M8 5.5v13l10-6.5z'), stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="1.5" fill="currentColor"/>',
  core: `<circle cx="12" cy="12" r="4.5" fill="currentColor"/>${line('M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4')}`,
  map: line('M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20zM9 4v13.5M15 6.5V20', 1.8), rig: line('M4 18 12 5l8 13zM8 11.5h8M12 5v13', 1.8),
  mend: line('M14.5 6.5a4 4 0 0 0-5.3 5.3L4 17v3h3l5.2-5.2a4 4 0 0 0 5.3-5.3l-2.6 2.6-2.4-.6-.6-2.4z', 1.8),
  copy: `${line('M8 8h11v11H8z', 1.8)}${line('M5 15V5h10', 1.8)}`, menu: line('M4 7h16M4 12h16M4 17h16'), help: `${line('M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4', 2.2)}<circle cx="12" cy="18" r="1.4" fill="currentColor"/>`,
  people: `<circle cx="9" cy="8.5" r="3.4" fill="currentColor"/>${full('M2.5 19c.4-4 3-6 6.5-6s6.1 2 6.5 6z')}<circle cx="17" cy="9.5" r="2.5" fill="currentColor"/>${full('M16.5 13.5c2.9-.2 4.7 1.7 5 5h-4c-.1-2-.5-3.6-1.9-4.7z')}`,
  lock: `<rect x="6" y="11" width="12" height="9" rx="2" fill="currentColor"/>${line('M8.5 11V8a3.5 3.5 0 0 1 7 0v3')}`, cross: line('M6.5 6.5l11 11M17.5 6.5l-11 11', 2.6), check: line('M5 12.5l4.5 4.5L19 7.5', 3),
  salvo: `<circle cx="6" cy="6" r="3" fill="currentColor"/><circle cx="6" cy="18" r="3" fill="currentColor"/>${line('M12 6l7 5M12 18l7-5')}<circle cx="20" cy="12" r="2.4" fill="currentColor"/>`, again: line('M19 12a7 7 0 1 1-2.2-5.1M19 3.5V8h-4.5', 2.2),
  wind: line('M3 9h11a2.5 2.5 0 1 0-2.5-2.5M3 13h15a2.5 2.5 0 1 1-2.5 2.5M3 17h7', 1.9), skip: '<path d="M5 6v12l7-6zM12.5 6v12l7-6z" fill="currentColor"/>',
  // While building: off the ground on a crane, down again, both sides at once.
  lift: `${line('M12 2v5M9.4 11.2a2.7 2.7 0 1 0 2.6-4.2', 1.9)}${line('M4 21h16M7.5 17.5 12 13l4.5 4.5', 2.1)}`, lower: line('M12 3v11M7 9.5l5 5 5-5M4 20h16', 2.2),
  mirror: `${line('M12 3v2.5M12 8v2.5M12 13v2.5M12 18v2.5', 1.8)}${full('M9.4 6v12H2.6z')}${line('M14.8 7.4v9.9l5.6-.1z', 1.7)}`,
  // Getting about: the steps of engine and tread, setting the rig level, and the three devices for it.
  engine: `${line('M4 10v7h3l2 2.5h7V17h2.5v1.5H21v-7h-2.5V13H16V9H9L7 10zM10 9V6M14 9V6M8 5.5h8', 1.8)}`,
  tread: `${line('M5 3v18M19 3v18', 2.4)}${line('M8.4 8.2 12 5l3.6 3.2M8.4 14 12 10.8l3.6 3.2M8.4 19.8 12 16.6l3.6 3.2', 2.4)}`,
  level: `${line('M2.5 21.3 21.5 16.2', 2.2)}${full('M4.6 10.4 17.4 7l1.2 4.4L5.8 14.8z')}<circle cx="8.4" cy="15.8" r="2.1" fill="currentColor"/><circle cx="16.7" cy="13.6" r="2.1" fill="currentColor"/>`,
  gyro: `<circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="2"/><ellipse cx="12" cy="12" rx="3.6" ry="8.6" fill="none" stroke="currentColor" stroke-width="1.7" transform="rotate(28 12 12)"/><circle cx="12" cy="12" r="2.3" fill="currentColor"/>`,
  jets: `${full('M4.2 4h5v4.6l1.6 3.4H2.6l1.6-3.4zM14.8 4h5v4.6l1.6 3.4h-8.2l1.6-3.4z')}${line('M4.6 14.8v2.6M6.7 14.8v6M8.8 14.8v2.6M15.2 14.8v2.6M17.3 14.8v6M19.4 14.8v2.6', 1.7)}`,
  legs: `${line('M4 5h16', 3)}${line('M8 6 5 12.5 7.5 19M16 6l3 6.5L16.5 19', 2.2)}${line('M4.6 20h5.8M13.6 20h5.8', 2.4)}`,
} as const;
export type Art = keyof typeof ART;

export function art(name: Art, cls = 'ic'): HTMLElement {
  const el = document.createElement('i');
  el.className = cls;
  el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ART[name]}</svg>`; // constant markup from this file
  return el;
}
