// Asks the browser what kind of device this is (src/stats/device.ts says what is made of it).

import type { DeviceFacts } from '../stats/device';
import { deviceFacts } from '../stats/device';

interface Hints { model?: string; platformVersion?: string }
type Nav = Navigator & { userAgentData?: { getHighEntropyValues?(names: string[]): Promise<Hints> }; deviceMemory?: number; connection?: { saveData?: boolean } };

/** Gives a function that always has the answer: the name of a phone comes a moment after the rest. `art`: whether the menu has shown its pictures. */
export function askDevice(installed: () => boolean, art: () => boolean | null): () => DeviceFacts {
  const nav = navigator as Nav;
  let hints: Hints = {};
  nav.userAgentData?.getHighEntropyValues?.(['model', 'platformVersion']).then((got) => { hints = got; }, () => undefined);
  return () => deviceFacts({
    ua: nav.userAgent, ...(hints.model ? { model: hints.model } : {}), ...(hints.platformVersion ? { platformVersion: hints.platformVersion } : {}),
    touches: nav.maxTouchPoints ?? 0, coarse: window.matchMedia('(pointer: coarse)').matches, installed: installed(), width: window.innerWidth, height: window.innerHeight, ratio: window.devicePixelRatio || 1,
    ...(nav.deviceMemory ? { memory: nav.deviceMemory } : {}), ...(nav.hardwareConcurrency ? { cores: nav.hardwareConcurrency } : {}), lang: nav.language,
    saves: nav.connection?.saveData === true, calm: window.matchMedia('(prefers-reduced-motion: reduce)').matches, art: art(),
  });
}

/** How the player came to this page: 'invite', 'direct', or the name of another site, without the address of its page. */
export function cameFrom(search: string, referrer: string, here: string): string {
  const q = new URLSearchParams(search);
  if (q.has('join') || q.has('open')) return 'invite';
  try {
    const from = new URL(referrer), own = new URL(here);
    return !/^https?:$/.test(from.protocol) || (from.origin === own.origin && from.pathname.startsWith(own.pathname.replace(/[^/]*$/, ''))) ? 'direct' : from.hostname;
  } catch { return 'direct'; }
}

/** The last mistakes of the program, in short: for the count of a visit and for reports of problems. */
export class ErrorLog {
  readonly last: string[] = [];
  constructor(private readonly plain: (text: string) => string) {}
  /** Told of every one. */
  heard: ((text: string) => void) | null = null;
  add(what: unknown, where = ''): void {
    const text = what instanceof Error ? `${what.name}: ${what.message} ${/(?:at |@).*/.exec(what.stack ?? '')?.[0] ?? where}` : `${String(what)} ${where}`;
    // (Said by browsers when a page is laid out twice in one picture. It means nothing.)
    if (/ResizeObserver loop/.test(text)) return;
    const short = this.plain(text);
    this.heard?.(short);
    if (this.last.at(-1) !== short) this.last.push(short);
    if (this.last.length > 4) this.last.shift();
  }
}
