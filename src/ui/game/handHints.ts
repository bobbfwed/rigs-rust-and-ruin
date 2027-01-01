// The first live battle explains itself: short hints, one at a time, each gone once the player has done it. The one
// for flying comes with the first rig that flies, however long that takes.

import type { KeyAction } from '../../settings';

const KEY = 'rrr.hands';
/** What is kept begins with this: the keys have changed since the first version, so whoever knew those gets the hints once more. */
const EDITION = '2:';
/** One that has stood there for so long has been read. */
const READ_MS = 14000;
/** Doing it for so long is doing it. */
const DONE_MS = { drive: 500, fire: 350, hop: 1, fly: 1200 } as const;
export type HandStep = keyof typeof DONE_MS;
/** Whoever has built a rig that flies wants to do that first. */
const STEPS: readonly HandStep[] = ['fly', 'drive', 'fire', 'hop'];
/** What a rig can do now: it hops, or it flies. The other one waits for a rig that can. */
const fits = (s: HandStep, flies: boolean, armed: boolean): boolean => (s === 'fly' ? flies : s === 'hop' ? !flies : s === 'fire' ? armed : true);

/** What the player has in hand. */
export type Hand = 'touch' | 'keys' | 'pad';
/** `k`: what stands on the key or the button for it. */
export function handText(hand: Hand, step: HandStep, k: (a: KeyAction | 'less' | 'more') => string): string {
  if (hand === 'touch') return TOUCH_TEXT[step];
  if (hand === 'pad') return { drive: 'The left stick drives.', fire: `The right stick aims, ${k('less')} and ${k('more')} set the power. Hold ${k('fire')}: every gun fires again as it loads.`, hop: `Hold ${k('jump')} and let go: a hop. Held longer, it goes further.`, fly: 'Left stick up: thrust. Sideways in the air: it leans and flies that way.' }[step];
  return { drive: `Drive with ${k('left')} and ${k('right')}.`, fire: `The mouse aims: further from the rig, more power. Hold ${k('fire')} or the button: every gun fires again as it loads.`, hop: `Hold ${k('jump')} and let go: a hop. Held longer, it goes further.`, fly: `Hold ${k('jump')}: thrust. In the air ${k('leanl')} and ${k('leanr')} lean the rig, and it flies that way.` }[step];
}
const TOUCH_TEXT: Record<HandStep, string> = {
  ...{ drive: 'Left thumb: pull the stick to drive.', fire: 'Right ring: aim. Hold Fire, or pull the ring to its rim.', hop: 'Hold Hop, let go: longer held, further.', fly: 'Stick up: thrust. Sideways in the air: it leans and flies that way.' },
};

export class HandHints {
  private readonly done = new Set<HandStep>();
  private readonly ms: Record<HandStep, number> = { drive: 0, fire: 0, hop: 0, fly: 0 };
  private shown = 0;
  private last = -1;

  constructor(private readonly store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null) {
    let kept: string | null = null;
    try { kept = store ? store.getItem(KEY) : `${EDITION}${STEPS.join()}`; } catch { /* no storage: not every time anew */ kept = `${EDITION}${STEPS.join()}`; }
    if (kept?.startsWith(EDITION)) for (const s of STEPS) if (kept.slice(EDITION.length).split(',').includes(s)) this.done.add(s);
  }

  private flies = false;
  private armed = true;
  get step(): HandStep | null { return STEPS.find(s => !this.done.has(s) && fits(s, this.flies, this.armed)) ?? null; }

  /** Every frame of a live battle in which the player has the rig: what is being done right now, and whether the rig flies and has a gun. True when the hint changes. */
  look(now: number, doing: Record<HandStep, boolean>, flies: boolean, armed = true): boolean {
    if (flies !== this.flies || armed !== this.armed) { this.flies = flies; this.armed = armed; this.shown = 0; }
    const was = this.step, dt = this.last < 0 ? 0 : Math.min(100, now - this.last);
    this.last = now;
    if (!was) return false;
    for (const s of STEPS) if (doing[s]) { this.ms[s] += Math.max(1, dt); if (this.ms[s] >= DONE_MS[s]) this.done.add(s); }
    this.shown += dt;
    if (this.shown > READ_MS) this.done.add(was);
    if (this.step === was) return false;
    this.shown = 0;
    try { this.store?.setItem(KEY, EDITION + STEPS.filter(s => this.done.has(s)).join()); } catch { /* then it comes again next time */ }
    return true;
  }

  /** From the help: once more from the start. */
  again(): void { this.done.clear(); this.shown = 0; for (const s of STEPS) this.ms[s] = 0; try { this.store?.removeItem(KEY); } catch { /* fine */ } }
}
