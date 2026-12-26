// When the plan being made goes to the host, who plays it if the time runs out.

import { DRAFT_LAST_INTERVAL_MS, LAST_MS } from '../../session/clientSession';

const PAUSE = 250;

/** Milliseconds to wait after sending before the next plan goes out. */
export const pauseAfter = (left: number | null): number => (left !== null && left <= LAST_MS ? DRAFT_LAST_INTERVAL_MS : PAUSE);

/** So long before the time is up, what the hand is building counts as let go: it still has to reach the host. Milliseconds. */
const LET_GO_MS = 600;
export const handsOff = (left: number | null): boolean => left !== null && left <= LET_GO_MS;

/** Nothing has been sent of this plan yet. */
export const UNSENT = -1;
/** A plan kept by the host has reached a page that was opened again by then. Milliseconds. */
const KEPT_MS = 1500;
/**
 * Whether the host has to hear of the plan at all. `sent`: the version it has heard of last, or UNSENT. A plan nobody has touched is
 * not sent: the host may still have an earlier one for this page. Only auto-upright that is switched off must be said before the time
 * is up, or the rig would fight with it on. `age`: how long this page has had the plan.
 */
export function hasNews(o: { version: number; sent: number; auto: boolean; left: number | null; age: number }): boolean {
  if (o.version === o.sent) return false;
  return o.version > 0 || (!o.auto && o.left !== null && o.left <= LAST_MS && o.age >= KEPT_MS);
}

/**
 * Whether a changed plan is sent now. `left`: milliseconds until the time is up, null without a limit. While
 * something is being dragged it waits for the hand to let go, but not in the last seconds: then nobody can let go in time.
 */
export function sendsNow(o: { left: number | null; drag: boolean; now: number; notBefore: number }): boolean {
  if (o.drag && (o.left === null || o.left > LAST_MS)) return false;
  return o.now >= o.notBefore;
}
