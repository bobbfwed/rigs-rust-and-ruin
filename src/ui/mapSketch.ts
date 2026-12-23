// A small picture for each map in the lobby: how its ground shrinks. Drawn as plain SVG; the text is a
// fixed constant of this file.

const ground = '<path d="M14 58V38q14-7 30-3l16 5q14 3 28-4t32 2v20z" fill="#1a2643"/><path d="M14 38q14-7 30-3l16 5q14 3 28-4t32 2" fill="none" stroke="#a9dcee" stroke-width="1.6"/>';
const PICTURES: Readonly<Record<string, string>> = {
  storm: `${ground}<g fill="#6b2f3a" fill-opacity=".75"><path d="M0 0h20q6 8 0 15t2 15-3 14 1 14H0z"/><path d="M134 0h-20q-6 8 0 15t-2 15 3 14-1 14h20z"/></g><g fill="none" stroke="#ffb09a" stroke-width="1.4"><path d="M9 8l4 12-5 6 5 14M125 12l-4 10 5 7-4 12"/></g>`,
  crumble: '<path d="M44 58V34l16 5q14 3 28-4v23z" fill="#1a2643"/><path d="M44 34l16 5q14 3 28-4" fill="none" stroke="#a9dcee" stroke-width="1.6"/><g fill="#1a2643" stroke="#e56b3c" stroke-width="1.2"><path d="M36 40l-14 2-6 10 16 3z"/><path d="M12 46l-7 4 4 8 7-3z"/><path d="M96 38l14 3 5 10-15 3z"/><path d="M121 46l8 4-4 8-7-4z"/></g>',
  flood: `${ground}<path d="M0 46q8-4 16 0t16 0 16 0 16 0 16 0 16 0 16 0 16 0 6 0V58H0z" fill="#1a6677" fill-opacity=".85"/><path d="M0 46q8-4 16 0t16 0 16 0 16 0 16 0 16 0 16 0 16 0 6 0" fill="none" stroke="#7fd0e2" stroke-width="1.4"/><path d="M67 26V12M62 17l5-5 5 5" fill="none" stroke="#7fd0e2" stroke-width="1.8"/>`,
  open: '<path d="M0 58V44q20-6 44-2t42-3 48 3v16z" fill="#1a2643"/><path d="M0 44q20-6 44-2t42-3 48 3" fill="none" stroke="#a9dcee" stroke-width="1.6"/><path d="M42 24H14M20 19l-6 5 6 5M92 24h28M114 19l6 5-6 5" fill="none" stroke="#7fd0e2" stroke-width="1.8"/>',
};

export function mapSketch(id: string): HTMLElement | null {
  const body = PICTURES[id];
  if (!body) return null;
  const el = document.createElement('span');
  el.className = 'map-sketch';
  el.innerHTML = `<svg viewBox="0 0 134 58" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${body}</svg>`; // constant markup from this file
  return el;
}
