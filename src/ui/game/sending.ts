// When the plan being made goes to the host, who plays it if the time runs out.

import { DRAFT_LAST_INTERVAL_MS, LAST_MS } from '../../session/clientSession';

const PAUSE = 250;

/** Milliseconds to wait after sending before the next plan goes out. */
export const pauseAfter = (left: number | null): number => (left !== null && left <= LAST_MS ? DRAFT_LAST_INTERVAL_MS : PAUSE);

/**
 * Whether a changed plan is sent now. `left`: milliseconds until the time is up, null without a limit. While
 * something is being dragged it waits for the hand to let go, but not in the last seconds: then nobody can let go in time.
 */
export function sendsNow(o: { left: number | null; drag: boolean; now: number; notBefore: number }): boolean {
  if (o.drag && (o.left === null || o.left > LAST_MS)) return false;
  return o.now >= o.notBefore;
}
