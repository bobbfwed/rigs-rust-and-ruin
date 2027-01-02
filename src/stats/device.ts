// What kind of device the game runs on, from what the browser says about itself: for the records of visits and for reports of problems. Coarse on purpose: it
// is there to see on what the game has to run well, not to know a device again. No DOM; src/app/deviceFacts.ts asks the browser.

/** What a browser says. Most of it is missing in some browser. */
export interface Told {
  ua: string;
  /** From `navigator.userAgentData`, which Chromium browsers have: there the other text no longer names the phone. */
  model?: string; platformVersion?: string;
  /** Fingers that the screen can tell apart, and whether a finger is the main way to point. */
  touches: number; coarse: boolean;
  installed: boolean;
  width: number; height: number; ratio: number;
  memory?: number; cores?: number; lang?: string;
  /** It asks pages to save data; it asks for less movement; the menu has shown its pictures (null: the menu was not there yet). */
  saves?: boolean; calm?: boolean; art?: boolean | null;
}
export type DeviceKind = 'phone' | 'tablet' | 'computer';
export interface DeviceFacts {
  kind: DeviceKind;
  /** '' where the browser does not say. */
  model: string;
  sys: string; web: string;
  installed: boolean;
  /** The page in CSS pixels, like 840x390, in steps. */
  view: string;
  /** Device pixels per CSS pixel, gigabytes, processor cores: 0 where unknown, or where the model says it already. */
  ratio: number; mem: number; cores: number;
  lang: string;
  saves: boolean; calm: boolean;
  /** The pictures behind the menu: 1 shown, 2 not shown, 0 the menu was not there yet. */
  art: 0 | 1 | 2;
}

const clean = (s: string, most: number): string => s.replace(/[^A-Za-z0-9 ._+()/-]/g, '').replace(/\s+/g, ' ').trim().slice(0, most);
const first = (ua: string, re: RegExp): string => re.exec(ua)?.[1] ?? '';
const major = (v: string | undefined): string => first(v ?? '', /^(\d{1,3})/);

const BROWSERS: readonly (readonly [string, RegExp])[] = [
  ['Edge', /(?:Edg|EdgA|EdgiOS)\/(\d+)/], ['Opera', /(?:OPR|OPT)\/(\d+)/], ['Samsung Internet', /SamsungBrowser\/(\d+)/], ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
  ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/(\d+).*Safari/],
];

/** Android says what it is in the old text as well, unless the browser hides it ("Android 10; K" stands for any phone). */
function androidModel(ua: string): string {
  const m = first(ua, /Android [\d.]+; ([^;)]+?)(?: Build\/[^;)]*)?[;)]/);
  return /^(K|Mobile|Tablet|rv:.*|wv)$/.test(m) ? '' : m;
}

function systemOf(t: Told, kind: 'ios' | 'android' | null): string {
  const v = major(t.platformVersion);
  if (kind === 'ios') return `iOS ${first(t.ua, / OS (\d+)_/) || first(t.ua, /Version\/(\d+)/)}`.trim();
  if (kind === 'android') return `Android ${v || first(t.ua, /Android (\d+)/)}`.trim();
  // (Windows 11 still calls itself 10 in the old text; the new number begins at 13.)
  if (/Windows/.test(t.ua)) return v === '' ? 'Windows' : Number(v) >= 13 ? 'Windows 11' : 'Windows 10';
  if (/CrOS/.test(t.ua)) return 'ChromeOS';
  if (/Mac OS X|Macintosh/.test(t.ua)) return `macOS ${v}`.trim();
  return /Linux/.test(t.ua) ? 'Linux' : '';
}

export function deviceFacts(t: Told): DeviceFacts {
  // (An iPad says it is a Mac. No Mac has a touch screen.)
  const iPad = /iPad/.test(t.ua) || (/Macintosh/.test(t.ua) && t.touches > 1), ios = iPad || /iPhone|iPod/.test(t.ua), android = /Android/.test(t.ua);
  const kind: DeviceKind = iPad || (android && !/Mobile/.test(t.ua)) ? 'tablet' : ios || android ? 'phone' : 'computer';
  const model = ios ? (iPad ? 'iPad' : 'iPhone') : clean(t.model || (android ? androidModel(t.ua) : ''), 40);
  const web = BROWSERS.find(([, re]) => re.test(t.ua));
  // (A window on a computer can have any size, and an odd one would be a mark of its owner.)
  const step = kind === 'computer' ? 50 : 10, px = (n: number): number => Math.max(0, Math.min(9950, Math.floor(n / step) * step));
  // What the model says already is left out: an unusual zoom beside a rare model would only make the device easier to know again.
  const known = android && model !== '', cores = t.cores ?? 0;
  return {
    kind, model, sys: clean(systemOf(t, ios ? 'ios' : android ? 'android' : null), 24), web: web ? `${web[0]} ${web[1].exec(t.ua)![1]!.slice(0, 4)}` : '', installed: t.installed, view: `${px(t.width)}x${px(t.height)}`,
    ratio: known ? 0 : Math.min(9, Math.round(t.ratio * 2) / 2), mem: known ? 0 : Math.min(64, t.memory ?? 0), cores: known ? 0 : [32, 16, 12, 8, 6, 4, 2].find(n => cores >= n) ?? 0,
    lang: (/^[a-z]{2,3}(?=$|-)/.exec((t.lang ?? '').toLowerCase())?.[0]) ?? '',
    saves: t.saves === true, calm: t.calm === true, art: t.art === true ? 1 : t.art === false ? 2 : 0,
  };
}

/**
 * The text of an error without anything that leads to somebody: of an address only the name of the file stays, and numbers that could be a code or a mail
 * address go.
 */
export function plainError(text: string, most = 120): string {
  return text.replace(/\b(?:https?|blob|file|wss?|chrome-extension|moz-extension):\/*[^\s)'"]*/gi, (url) => { const name = /([\w.-]+\.(?:js|ts|html))(?:\?[^:\s]*)?((?::\d+){0,2})$/i.exec(url); return name ? name[1]! + name[2]! : '(address)'; })
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '(mail)').replace(/\b[0-9a-f]{16,}\b/gi, '(id)').replace(/\s+/g, ' ').trim().slice(0, most);
}
