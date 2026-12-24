// The first live battle explains itself: three short hints, one at a time, each gone once the player has done it.

const KEY = 'rrr.hands';
/** What is kept begins with this: the keys have changed since the first version, so whoever knew those gets the hints once more. */
const EDITION = '2:';
/** One that has stood there for so long has been read. */
const READ_MS = 14000;
/** Doing it for so long is doing it. */
const DONE_MS = { drive: 500, fire: 350, hop: 1 } as const;
export type HandStep = keyof typeof DONE_MS;
const STEPS: readonly HandStep[] = ['drive', 'fire', 'hop'];

export const HAND_TEXT: Record<'touch' | 'keys', Record<HandStep, string>> = {
  keys: { drive: 'Drive with A and D.', fire: 'The mouse aims: further from the rig, more power. Space fires.', hop: 'Hold W and let go: a hop. Held longer, it goes further.' },
  touch: { drive: 'Left thumb: pull the stick to drive.', fire: 'Right ring: aim. Further out, more power.', hop: 'Hold Hop, let go: longer held, further.' },
};

export class HandHints {
  private readonly done = new Set<HandStep>();
  private readonly ms: Record<HandStep, number> = { drive: 0, fire: 0, hop: 0 };
  private shown = 0;
  private last = -1;

  constructor(private readonly store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null) {
    let kept: string | null = null;
    try { kept = store ? store.getItem(KEY) : `${EDITION}${STEPS.join()}`; } catch { /* no storage: not every time anew */ kept = `${EDITION}${STEPS.join()}`; }
    if (kept?.startsWith(EDITION)) for (const s of STEPS) if (kept.slice(EDITION.length).split(',').includes(s)) this.done.add(s);
  }

  get step(): HandStep | null { return STEPS.find(s => !this.done.has(s)) ?? null; }

  /** Every frame of a live battle in which the player has the rig: what is being done right now. True when the hint changes. */
  look(now: number, doing: Record<HandStep, boolean>): boolean {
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
