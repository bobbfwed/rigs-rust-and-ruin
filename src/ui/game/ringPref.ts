// Whether the aiming ring fires at its rim, as the player has set it: on unless switched off, remembered on this device.

export const RING_KEY = 'rrr.ring';

interface KeyValue { getItem(k: string): string | null; setItem(k: string, v: string): void }

/** The stored choice, or on when there is none (or storage fails). */
export function loadRing(storage: KeyValue | null): boolean {
  try { return storage?.getItem(RING_KEY) !== 'off'; } catch { return true; }
}
export function saveRing(storage: KeyValue | null, on: boolean): void {
  try { storage?.setItem(RING_KEY, on ? 'on' : 'off'); } catch { /* private mode, quota: this visit only */ }
}
