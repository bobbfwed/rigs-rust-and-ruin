// Full screen on phones and tablets: in a browser tab held sideways the address bar and the phone's own bars
// take a quarter of the height. The browser allows it only within a tap, so the taps that lead into a match
// ask for it, each before it does anything else. Every part may be missing or refuse (iPhone): then nothing.
//
// The game is made for a screen held sideways. The installed app says so in its manifest; in a browser's tab only a page that fills the screen may turn it, so
// the cover that an upright phone gets (src/ui/turn.ts) has a button for that, and where nothing of it works it asks to turn the phone.
//
// No DOM here, tested with made-up parts in Vitest; main.ts wires it to the page.

import type { KeyStore } from '../session/store';

export const FULL_SCREEN_KEY = 'rrr.fullscreen';

export interface FullScreenParts {
  /** documentElement.requestFullscreen; undefined where there is nothing to gain: no such thing, a mouse, the installed app. */
  request?: () => Promise<void>;
  exit: () => Promise<void>;
  /** screen.orientation.lock('landscape'); browsers allow it in full screen only, and some in the installed app. */
  lock?: () => Promise<void>;
  /** Fills the screen also where `request` is left out because nothing else would be gained by it: the installed app. */
  turn?: () => Promise<void>;
  /** The page fills the screen now. */
  active: () => boolean;
  visible: () => boolean;
  now: () => number;
  store: KeyStore;
}

export class FullScreen {
  /** The player left it by the phone's own gesture: not again in this match, unless they ask. */
  private left = false;
  private leftAt = 0;
  /** The next end of full screen is ours. */
  private leaving = false;
  private was = false;
  /** The page has been out of sight since it was last known to fill the screen. */
  private away = false;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly parts: FullScreenParts) {}

  /** Whether there is anything to offer on this device. */
  get possible(): boolean { return this.parts.request !== undefined; }
  get active(): boolean { return this.parts.active(); }
  /** The player's choice, kept on the device: matches are played in full screen. */
  get wanted(): boolean { return this.parts.store.get(FULL_SCREEN_KEY) !== '0'; }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  /** A tap that starts or enters a match. Call it before anything is waited for. */
  begin(): void { this.left = false; this.goOn(); }
  /** A tap within the running match (Resume). */
  goOn(): void { if (this.possible && this.wanted && !this.left && !this.active) this.enter(); }

  /** Whether a tap can turn the picture. */
  get canTurn(): boolean { return this.parts.lock !== undefined && (this.parts.turn ?? this.parts.request) !== undefined; }
  /** The tap on the cover of an upright phone. What the player has chosen for full screen stays as it was. */
  turn(): void {
    const { lock } = this.parts, fill = this.parts.turn ?? this.parts.request;
    if (!lock || !fill) return;
    this.left = false;
    (this.active ? attempt(lock) : attempt(fill).then(() => attempt(lock))).catch(() => undefined);
  }
  /** The installed app, at its start and whenever it comes back: some browsers let it turn the screen without a tap. */
  keepTurned(): void { if (this.parts.lock) attempt(this.parts.lock).catch(() => undefined); }

  /** The button: `on` counts for later matches as well. */
  set(on: boolean): void {
    if (!this.possible) return;
    this.parts.store.set(FULL_SCREEN_KEY, on ? '1' : '0');
    this.left = false;
    if (on && !this.active) this.enter();
    else if (!on && this.active) {
      this.leaving = true;
      attempt(this.parts.exit).catch(() => { this.leaving = false; });
    }
    this.tell();
  }

  /** The page's `fullscreenchange`. */
  changed(): void {
    const now = this.active;
    // (Ended because the page went out of sight: nobody chose that. A phone tells of the end a little before it, or
    // only when the page is back in sight: see `hidden`.)
    if (this.was && !now && !this.leaving && !this.away && this.parts.visible()) { this.left = true; this.leftAt = this.parts.now(); }
    if (now) this.away = false;
    this.was = now;
    this.leaving = false;
    this.tell();
  }

  /** The page goes out of sight (home button, a call). What ended full screen a moment ago was that, not a wish. */
  hidden(): void {
    this.away = true;
    if (this.left && this.parts.now() - this.leftAt < 1500) this.left = false;
  }

  private enter(): void {
    const { request, lock } = this.parts;
    if (!request) return;
    attempt(request).then(() => (lock ? attempt(lock) : undefined)).catch(() => undefined);
  }

  private tell(): void { for (const fn of [...this.listeners]) fn(); }
}

/** Runs it at once; what it throws becomes a refusal like any other. */
function attempt(fn: () => Promise<void>): Promise<void> {
  try { return Promise.resolve(fn()); } catch (e) { return Promise.reject(e instanceof Error ? e : new Error(String(e))); }
}
