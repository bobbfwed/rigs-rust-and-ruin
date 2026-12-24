// The two kinds of battle as small drawings for the lobby: a rig with the hands on it, or a rig with its plan.
// Constant markup from this file only.

const RIG = (x: number, y: number): string => `<g transform="translate(${x} ${y})" fill="none" stroke="#8fc4e8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M-19 9-13-9 0-17 13-9 19 9zM-13-9H13M-19 9 0-17 19 9M-13-9 0 9 13-9"/><circle cy="-1" r="4.6" fill="#bfe6ff" stroke="none"/><g fill="#0c1734" stroke="#dcebf7"><circle cx="-19" cy="13" r="5"/><circle cx="19" cy="13" r="5"/></g></g>`;
// (Wider than the drawing: the field it stands in may be flatter.)
const GROUND = '<path d="M-200 60H0q40-5 78-3t102-2h200v60h-580z" fill="#233a63"/><path d="M-200 60H0q40-5 78-3t102-2h200" fill="none" stroke="#6fbfc4" stroke-width="1.6"/>';
const arrow = (d: string): string => `<path d="${d}" fill="#7fd6e6"/>`;

const LIVE = `${GROUND}${RIG(74, 39)}${arrow('M44 52v-10l-11 5zM104 52v-10l11 5z')}
<path d="M84 19l5 2.6 34-16.4-2.6-5.4z" fill="none" stroke="#ffd9a0" stroke-width="1.4" transform="translate(0 4)"/><path d="M84 23l5 2.6 22-10.8-2.4-4.6z" fill="#ffb45e"/>
<g fill="#16264a" stroke="#a9c4dd" stroke-width="1.4"><rect x="138" y="22" width="34" height="13" rx="3"/><rect x="138" y="6" width="15.5" height="13" rx="3"/><rect x="156.500" y="6" width="15.500" height="13" rx="3"/></g>
<path d="M143 12.500l5-3v6zM167 12.500l-5-3v6zM146 28.500h18" fill="#dcebf7" stroke="#dcebf7" stroke-width="1.6"/>`;
const PLANNED = `<g transform="translate(0 -14)">${GROUND}${RIG(34, 39)}</g><path d="M46 8Q104-14 146 38" fill="none" stroke="#ffe2b4" stroke-width="2.4" stroke-dasharray="0.1 6" stroke-linecap="round"/><path d="M141 33l10 10M151 33l-10 10" stroke="#ffd9a0" stroke-width="2"/>
<rect x="6" y="52" width="168" height="24" rx="4" fill="#0b1530" stroke="#3b557f"/><rect x="12" y="56" width="58" height="7" rx="2" fill="#4fa6b8"/><rect x="92" y="56" width="34" height="7" rx="2" fill="#4fa6b8"/><rect x="34" y="66" width="11" height="7" rx="2" fill="#ffb45e"/><rect x="84" y="66" width="11" height="7" rx="2" fill="#ffb45e"/><rect x="140" y="66" width="11" height="7" rx="2" fill="#ffb45e"/><path d="M76 50v27" stroke="#dcebf7" stroke-width="2"/><path d="M71 47h10l-5 6z" fill="#dcebf7"/>`;

export function battleSketch(live: boolean): HTMLElement {
  const el = document.createElement('span');
  el.className = 'battle-sketch';
  el.innerHTML = `<svg viewBox="0 0 180 80" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${live ? LIVE : PLANNED}</svg>`;
  return el;
}
