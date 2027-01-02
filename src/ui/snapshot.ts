// A picture of the game for a report of a problem (reportPanel.ts). Made on the device, and sent only if the player says so. It is made of the page itself: the
// canvas, and over it the interface, which the browser draws once more from a copy of the page inside an SVG picture. Names, the chat, and room codes are never
// in it. In a room with others the interface is left out altogether, because it says their names in many places.

import type { AppController } from '../app/controller';
import { PICTURE_MOST } from '../stats/reports';
import { runningGame } from './game/screen';

/** Wider than this it is never, and it aims at this many characters. */
const WIDE = 1280, AIM = Math.min(150_000, PICTURE_MOST);
/** What is never in a picture: dialogs over the game, the chat, the account, codes. */
const NEVER = '.chat-root, .settings-host, .report-host, .overlay-host, .account-host, .menu-corner, .turn-cover, .pad-pointer, .room-code, [data-sheet="people"], [data-sheet="mission"], [data-sheet="help"], [data-panel="pause"], .veil, script';
const LIKE_THE_CANVAS = ['position', 'left', 'top', 'right', 'bottom', 'display', 'opacity', 'transform', 'z-index', 'border-radius', 'margin', 'flex', 'visibility'];

/** Gives the picture as a data address once it is wanted; null: it could not be made. */
export type Snapshot = () => Promise<string | null>;

/** Whether there is a picture at all. In a lobby and in the list of public rooms there is hardly anything but names. */
const mayPicture = (ctrl: AppController): boolean => ctrl.screen !== 'public' && (ctrl.screen !== 'lobby' || ctrl.state.solo);

/** Keeps the page as it is at this moment. What takes time is done only when the picture is asked for. */
export function snapshot(ctrl: AppController, root: HTMLElement): Snapshot | null {
  if (!mayPicture(ctrl)) return null;
  const w = innerWidth, h = innerHeight, scale = Math.min(WIDE / w, Math.max(1, devicePixelRatio || 1)), game = ctrl.screen === 'game' ? runningGame() : null;
  if (ctrl.screen === 'game' && !game) return null;
  const world = game ? withoutNames(game.pic.canvas, game.pic.r, w, h, scale) : Promise.resolve(null);
  let page: HTMLElement | null = null;
  if (!ctrl.room || ctrl.state.solo) try { page = copyOf(root, game?.pic.canvas ?? null, ctrl.state.name, scale); } catch { /* without the interface, then */ }
  const scroll = { x: scrollX, y: scrollY };
  let made: Promise<string | null> | null = null;
  const make = async (): Promise<string | null> => {
    const behind = await world;
    if (game && !behind) return null;
    const out = canvasOf(Math.round(w * scale), Math.round(h * scale)), g = out.getContext('2d');
    if (!g) return null;
    const ground = (): void => { g.fillStyle = '#0a1226'; g.fillRect(0, 0, out.width, out.height); if (behind) g.drawImage(behind, 0, 0); };
    ground();
    if (page) try {
      const img = await pageImage(page, w, h, scroll, !!game);
      g.drawImage(img, 0, 0, out.width, out.height);
      g.getImageData(0, 0, 1, 1);
      return squeeze(out);
    } catch {
      // (Some browsers do not let a page look at such a picture.) The canvas alone still says a lot; without one there is nothing.
      if (!behind) return null;
      const alone = canvasOf(out.width, out.height);
      alone.getContext('2d')!.drawImage(behind, 0, 0);
      return squeeze(alone);
    }
    return behind ? squeeze(out) : null;
  };
  return () => (made ??= make().catch(() => null));
}

const canvasOf = (w: number, h: number): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };

/** The canvas of the game, drawn once with signs over the rigs that say no names. */
function withoutNames(canvas: HTMLCanvasElement, r: { nameless: (() => void) | null }, w: number, h: number, scale: number): Promise<HTMLCanvasElement | null> {
  return new Promise((done) => {
    const late = setTimeout(() => { r.nameless = null; done(null); }, 700);
    r.nameless = (): void => {
      r.nameless = null;
      clearTimeout(late);
      // (After this whole picture: marks are drawn over the world.)
      queueMicrotask(() => {
        const c = canvasOf(Math.round(w * scale), Math.round(h * scale));
        c.getContext('2d')?.drawImage(canvas, 0, 0, c.width, c.height);
        done(c);
      });
    };
  });
}

function copyOf(root: HTMLElement, world: HTMLCanvasElement | null, name: string, scale: number): HTMLElement {
  const copy = root.cloneNode(true) as HTMLElement, was = [...root.querySelectorAll<HTMLElement>('*')], now = [...copy.querySelectorAll<HTMLElement>('*')];
  was.forEach((el, i) => {
    const c = now[i]!;
    // What is scrolled stays where it is: a copy begins at its top.
    if (el.scrollTop > 0 && c.firstElementChild instanceof HTMLElement) c.firstElementChild.style.marginTop = `${-el.scrollTop}px`;
    if (!(el instanceof HTMLCanvasElement)) return;
    const img = document.createElement('img'), look = getComputedStyle(el);
    for (const k of LIKE_THE_CANVAS) img.style.setProperty(k, look.getPropertyValue(k));
    img.style.width = `${el.offsetWidth}px`; img.style.height = `${el.offsetHeight}px`;
    if (el === world) img.style.visibility = 'hidden';
    else if (el.width > 0 && el.height > 0 && el.offsetWidth > 0) {
      const small = canvasOf(Math.min(el.width, Math.round(el.offsetWidth * scale)), Math.min(el.height, Math.round(el.offsetHeight * scale)));
      small.getContext('2d')?.drawImage(el, 0, 0, small.width, small.height);
      img.src = small.toDataURL();
    }
    c.replaceWith(img);
  });
  for (const el of copy.querySelectorAll(NEVER)) el.remove();
  // (What somebody is writing, and a code half typed in, are nobody's business.)
  for (const el of copy.querySelectorAll('input, textarea')) { el.removeAttribute('value'); el.textContent = ''; }
  for (const el of copy.querySelectorAll('.code .box')) el.textContent = '';
  const own = name.trim(), mine = own !== '' && own !== 'You' ? new RegExp(`(?<![\\p{L}\\p{N}])${own.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu') : null, texts = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
  for (let t = texts.nextNode(); t; t = texts.nextNode()) {
    let s = (t.nodeValue ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');
    if (mine) s = s.replace(mine, 'Player');
    if (s !== t.nodeValue) t.nodeValue = s;
  }
  return copy;
}

/** All style rules that count now. (Asked here: inside an SVG picture a browser may answer questions about the screen differently.) */
function rulesOf(list: CSSRuleList, base: string): string {
  let out = '';
  for (const r of list) {
    if (r instanceof CSSMediaRule) { if (matchMedia(r.conditionText).matches) out += rulesOf(r.cssRules, base); } else if (!(r instanceof CSSKeyframesRule)) out += `${r.cssText.replace(/url\("?([^")]+)"?\)/g, (all, u: string) => (u.startsWith('data:') || u.startsWith('#') ? all : `url("${new URL(u, base).href}")`))}\n`;
  }
  return out;
}

/** Pictures that the page fetched itself, put into the text: an SVG picture may fetch nothing. */
async function withPictures(text: string): Promise<string> {
  const found = [...new Set([...text.matchAll(/url\((?:"|&quot;)?((?:https?|blob):[^")&]+)(?:"|&quot;)?\)/g)].map(m => m[1]!))].filter(u => u.startsWith(`${location.origin}/`) || u.startsWith('blob:'));
  const got = new Map(await Promise.all(found.slice(0, 16).map(async (u): Promise<[string, string]> => {
    try { return [u, await dataOf(await (await fetch(u)).blob())]; } catch { return [u, '']; }
  })));
  return text.replace(/((?:https?|blob):[^")&]+)(?=(?:"|&quot;)?\))/g, (all, u: string) => got.get(u) || 'data:,');
}
const dataOf = (b: Blob): Promise<string> => new Promise((done, fail) => { const r = new FileReader(); r.onload = (): void => done(String(r.result)); r.onerror = (): void => fail(new Error('not read')); r.readAsDataURL(b); });

async function pageImage(page: HTMLElement, w: number, h: number, scroll: { x: number; y: number }, clear: boolean): Promise<HTMLImageElement> {
  let css = '';
  for (const s of document.styleSheets) try { css += rulesOf(s.cssRules, s.href ?? document.baseURI); } catch { /* of another origin: there is none */ }
  css += '*, *::before, *::after { animation: none !important; transition: none !important; }\n';
  if (clear) css += 'html, body, #app, .screen-host, .game-live, .screen { background: none !important; } .sky, .backdrop { display: none !important; }\n';
  const doc = document.documentElement, body = document.body, style = getComputedStyle(doc), XHTML = 'http://www.w3.org/1999/xhtml';
  // (Pictures are named in full there; an address in the style of an element is relative to the page.)
  for (const el of page.querySelectorAll<HTMLElement>('[style*="url("]')) el.style.backgroundImage = el.style.backgroundImage.replace(/url\("?([^")]+)"?\)/g, (all, u: string) => (u.startsWith('data:') ? all : `url("${new URL(u, document.baseURI).href}")`));
  const wrap = document.createElementNS(XHTML, 'html'), inner = document.createElementNS(XHTML, 'body'), sheet = document.createElementNS(XHTML, 'style');
  wrap.setAttribute('class', doc.className); inner.setAttribute('class', body.className);
  for (const [k, v] of Object.entries(body.dataset)) inner.setAttribute(`data-${k}`, v ?? '');
  inner.setAttribute('style', `margin:0;width:${w}px;height:${h}px;transform:translate(${-scroll.x}px,${-scroll.y}px)`);
  sheet.textContent = css;
  inner.append(page);
  wrap.append(sheet, inner);
  const xml = await withPictures(new XMLSerializer().serializeToString(wrap));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" style="font-size:${style.fontSize}"><foreignObject x="0" y="0" width="${w}" height="${h}">${xml}</foreignObject></svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  // (The pictures inside it may come a moment later than it says.)
  await new Promise(done => setTimeout(done, 60));
  return img;
}

/** As good as it gets within the limit. */
function squeeze(full: HTMLCanvasElement): string | null {
  let c = full;
  for (let round = 0; round < 4; round++) {
    for (const q of [0.82, 0.68, 0.5, 0.35]) {
      let url = c.toDataURL('image/webp', q);
      // (A browser that cannot write that kind gives a PNG.)
      if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/jpeg', q);
      if (url.length <= AIM) return url;
    }
    const less = canvasOf(Math.round(c.width * 0.75), Math.round(c.height * 0.75));
    less.getContext('2d')?.drawImage(c, 0, 0, less.width, less.height);
    c = less;
  }
  return null;
}
